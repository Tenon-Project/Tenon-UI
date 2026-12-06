<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import {
  analyzePluginDevtoolsApi,
  closePluginTraceSessionApi,
  createPluginTraceSessionApi,
  getPluginDevtoolsCatalogApi,
  getPluginDevtoolsAuditApi,
  getPluginDevtoolsDiagnosticsApi,
  getPluginDevtoolsJobApi,
  getPluginDevtoolsModelRowsApi,
  getPluginTraceEventsApi,
  getPluginsApi,
  probePluginActionApi,
  probePluginApiApi,
  probePluginHookApi,
  probePluginStorageApi,
  probePluginStreamApi,
  profilePluginDevtoolsApi,
  testPluginDevtoolsApi,
  validatePluginDevtoolsApi,
} from '@/shared/api/plugins'
import { showRequestError } from '@/scripts/utils/apiError'
import message from '@/scripts/utils/message'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import { displayBrowserDateTime } from '@/shared/time/datetime'

type AnyObject = Record<string, any>
type DevtoolsTab = 'diagnostics' | 'models' | 'audit' | 'hooks' | 'actions' | 'commands' | 'trace' | 'probes'
type TestTarget = 'all' | 'unit' | 'component' | 'contract' | 'e2e' | 'security' | 'a11y'

interface PluginRow {
  id?: string
  name?: string
  version?: string
  status?: string
  desired_status?: string
  description?: string
}

interface ApiRouteOption {
  title: string
  subtitle: string
  value: string
  path: string
  methods: string[]
  requiredPermission?: string
  description?: string
  requestSchema?: AnyObject
  querySchema?: AnyObject
  responseSchema?: AnyObject
  source?: string
}

interface RoutePathParam {
  name: string
  token: string
  type: string
}

interface SchemaField {
  name: string
  type: string
  required: boolean
  example: unknown
  enumValues: string[]
  description: string
}

const router = useRouter()
const displayDateTime = (value: string | null | undefined) => displayBrowserDateTime(value, value || '-')
const { t, te } = useI18n()

const plugins = ref<PluginRow[]>([])
const search = ref('')
const selectedPluginId = ref('')
const tab = ref<DevtoolsTab>('diagnostics')
const loading = ref(false)
const actionLoading = ref<Record<string, boolean>>({})
const catalog = ref<AnyObject | null>(null)
const diagnostics = ref<AnyObject | null>(null)
const resultTitle = ref('')
const resultPayload = ref<AnyObject | null>(null)
let resultRevision = 0
let diagnosticsRequestToken = 0
let modelRowsRequestToken = 0
let auditRowsRequestToken = 0
const testTarget = ref<TestTarget>('contract')
const traceScopes = ref(['api', 'frontend'])
const traceSessions = ref<AnyObject[]>([])
const traceEvents = ref<AnyObject[]>([])
const activeTraceSession = ref('')
const selectedApiRouteKey = ref('')
const apiRoutePath = ref('health')
const apiMethod = ref('GET')
const apiPathParams = ref<Record<string, string>>({})
const apiPayloadFieldValues = ref<Record<string, unknown>>({})
const apiQueryFieldValues = ref<Record<string, unknown>>({})
const apiPayloadText = ref('{}')
const apiQueryText = ref('{}')
const apiConfirm = ref(false)
const streamId = ref('')
const storagePrefix = ref('')
const selectedModelName = ref('')
const modelRows = ref<AnyObject | null>(null)
const modelPage = ref(1)
const modelPageSize = ref(25)
const auditRows = ref<AnyObject | null>(null)
const auditPage = ref(1)
const auditPageSize = ref(25)
const selectedHookName = ref('')
const hookPayloadText = ref('{}')
const hookConfirm = ref(false)
const selectedActionName = ref('')
const actionPayloadText = ref('{}')
const actionConfirm = ref(false)
const jobPollTimers: number[] = []

const filteredPlugins = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) return plugins.value
  return plugins.value.filter((plugin) => {
    return [plugin.id, plugin.name, plugin.description, plugin.version]
      .filter(Boolean)
      .some((item) => String(item).toLowerCase().includes(keyword))
  })
})

const selectedPlugin = computed(() =>
  plugins.value.find((plugin) => plugin.id === selectedPluginId.value) || null,
)

const diagnosticsSummary = computed(() => {
  const manifest = diagnostics.value?.manifest || {}
  const registry = diagnostics.value?.registry || {}
  return [
    { label: t('plugin.devtools.labels.sdk'), value: manifest.sdk_version || t('plugin.devtools.values.notDeclared'), color: manifest.sdk_version ? 'success' : 'warning' },
    { label: t('plugin.devtools.labels.package'), value: manifest.package_format || 1, color: Number(manifest.package_format || 1) >= 2 ? 'success' : 'warning' },
    { label: t('plugin.devtools.registry.apiRoutes'), value: registry.api_routes?.length || 0, color: 'primary' },
    { label: t('plugin.devtools.registry.websocketRoutes'), value: registry.websocket_routes?.length || 0, color: 'primary' },
    { label: t('plugin.devtools.labels.models'), value: registry.database_models?.length || 0, color: 'primary' },
    { label: t('plugin.devtools.labels.actions'), value: registry.node_actions?.length || 0, color: 'primary' },
    { label: t('plugin.devtools.labels.hooks'), value: (registry.plugin_hooks?.length || 0) + (registry.event_definitions?.length || registry.events || 0), color: 'primary' },
    { label: t('plugin.devtools.labels.preferences'), value: registry.preferences || 0, color: 'primary' },
  ]
})

const activePluginId = computed(() => selectedPluginId.value || selectedPlugin.value?.id || '')
const resultDisplayTitle = computed(() => {
  if (!resultTitle.value) return t('plugin.devtools.result')
  const key = `plugin.devtools.results.${resultTitle.value.replace(/[-:]/g, '_')}`
  return te(key) ? t(key) : resultTitle.value
})
function resultFieldLabel(key: string) {
  return t(`plugin.devtools.resultFields.${key}`)
}

function formatResultValue(value: unknown) {
  if (typeof value === 'boolean') return value ? t('plugin.devtools.values.yes') : t('plugin.devtools.values.no')
  if (Array.isArray(value) || (value && typeof value === 'object')) return JSON.stringify(value)
  return value
}

const traceScopeItems = computed(() => [
  { title: t('plugin.devtools.scopes.api'), value: 'api' },
  { title: t('plugin.devtools.scopes.frontend'), value: 'frontend' },
  { title: t('plugin.devtools.scopes.stream'), value: 'stream' },
  { title: t('plugin.devtools.scopes.storage'), value: 'storage' },
  { title: t('plugin.devtools.scopes.lifecycle'), value: 'lifecycle' },
])
const pageSizeItems = computed(() => [10, 25, 50, 100].map((size) => ({
  title: t('plugin.devtools.values.pageSize', { size }),
  value: size,
})))
const apiRouteOptions = computed<ApiRouteOption[]>(() => {
  const routes = diagnostics.value?.registry?.api_routes
  if (!Array.isArray(routes)) return []
  return routes.map((route, index) => {
    const path = normalizeRoutePath(route?.path || '')
    const methods = normalizeRouteMethods(route?.methods)
    return {
      title: String(route?.name || path),
      subtitle: String(route?.description || route?.required_permission || ''),
      value: `${index}:${path}`,
      path,
      methods,
      requiredPermission: route?.required_permission || '',
      description: route?.description || '',
      requestSchema: normalizeSchema(route?.request_schema || route?.body_schema),
      querySchema: normalizeSchema(route?.query_schema),
      responseSchema: normalizeSchema(route?.response_schema),
      source: route?.source || '',
    }
  })
})
const selectedApiRoute = computed(() =>
  apiRouteOptions.value.find((item) => item.value === selectedApiRouteKey.value) || null,
)
const apiRouteParams = computed(() => extractRouteParams(apiRoutePath.value))
const resolvedApiRoutePath = computed(() => resolveRoutePath(apiRoutePath.value, apiPathParams.value))
const apiMethodItems = computed(() => selectedApiRoute.value?.methods?.length
  ? selectedApiRoute.value.methods
  : ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
)
const modelDefinitions = computed(() => objectArray(diagnostics.value?.registry?.database_models))
const modelOptions = computed(() => modelDefinitions.value.map((model) => ({
  title: String(model.name || model.table || '-'),
  subtitle: [
    model.table ? t('plugin.devtools.values.tableName', { table: model.table }) : '',
    t('plugin.devtools.values.fieldCount', { count: objectArray(model.field_definitions).length || Number(model.field_count || 0) }),
    t('plugin.devtools.values.relationCount', { count: objectArray(model.relations || model.foreign_keys).length }),
  ].filter(Boolean).join(' · '),
  value: String(model.name || model.table || ''),
})).filter((item) => item.value))
const selectedModelDefinition = computed(() =>
  modelDefinitions.value.find((model) => [model.name, model.table].map(String).includes(selectedModelName.value)) || null,
)
const declaredModelFields = computed(() => objectArray(modelRows.value?.declared_fields || selectedModelDefinition.value?.field_definitions))
const modelRelations = computed(() => objectArray(modelRows.value?.relations || selectedModelDefinition.value?.relations || selectedModelDefinition.value?.foreign_keys))
const modelColumns = computed<AnyObject[]>(() => {
  const columns = objectArray(modelRows.value?.columns)
  if (columns.length) return columns
  return declaredModelFields.value.map((field) => ({
    name: field.name,
    ...field,
    type_code: field.type || '',
    declared: field,
    source: 'declared',
  }))
})
const modelDataRows = computed(() => objectArray(modelRows.value?.rows))
const modelPagination = computed(() => {
  const pagination = modelRows.value?.pagination || {}
  const pageSize = Number(pagination.page_size || modelPageSize.value || 25)
  const total = Number(pagination.total || 0)
  const maxPage = Math.max(Number(pagination.max_page || Math.ceil(total / pageSize) || 1), 1)
  const page = Math.min(Math.max(Number(pagination.page || modelPage.value || 1), 1), maxPage)
  return {
    page,
    pageSize,
    total,
    maxPage,
    hasPrevious: Boolean(pagination.has_previous ?? page > 1),
    hasNext: Boolean(pagination.has_next ?? page < maxPage),
  }
})
const auditDefinitions = computed(() => objectArray(auditRows.value?.definitions || diagnostics.value?.registry?.audit_actions))
const auditDataRows = computed(() => objectArray(auditRows.value?.rows))
const auditPagination = computed(() => {
  const pagination = auditRows.value?.pagination || {}
  const pageSize = Number(pagination.page_size || auditPageSize.value || 25)
  const total = Number(pagination.total || 0)
  const maxPage = Math.max(Number(pagination.max_page || Math.ceil(total / pageSize) || 1), 1)
  const page = Math.min(Math.max(Number(pagination.page || auditPage.value || 1), 1), maxPage)
  return {
    page,
    pageSize,
    total,
    maxPage,
    hasPrevious: Boolean(pagination.has_previous ?? page > 1),
    hasNext: Boolean(pagination.has_next ?? page < maxPage),
  }
})
const hookOptions = computed(() => objectArray(diagnostics.value?.registry?.plugin_hooks).map((hook) => ({
  title: String(hook.name || '-'),
  value: String(hook.name || ''),
})).filter((item) => item.value))
const actionOptions = computed(() => objectArray(diagnostics.value?.registry?.node_actions).map((action) => ({
  title: String(action.full_action || action.name || '-'),
  value: String(action.full_action || action.name || ''),
})).filter((item) => item.value))
const selectedHookDefinition = computed(() =>
  objectArray(diagnostics.value?.registry?.plugin_hooks).find((hook) => String(hook.name || '') === selectedHookName.value) || null,
)
const selectedActionDefinition = computed(() =>
  objectArray(diagnostics.value?.registry?.node_actions).find((action) =>
    [action.full_action, action.name, `plugin:${activePluginId.value}:${action.name}`].map(String).includes(selectedActionName.value),
  ) || null,
)
const actualFrontendSdk = computed(() => stringArray(diagnostics.value?.runtime_usage?.frontend_sdk))
const actualFrontendUi = computed(() => stringArray(diagnostics.value?.runtime_usage?.frontend_ui))
const usageScanMeta = computed(() => diagnostics.value?.runtime_usage || {})
const scannedFilesLabel = computed(() =>
  t('plugin.devtools.values.scannedFiles', { count: Number(usageScanMeta.value?.scanned_files || 0) }),
)
/** 将注册表数组或计数字段统一转换为能力数量。 */
function countSurface(value: unknown): number {
  if (Array.isArray(value)) return value.length
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : 0
}
const diagnosticsCapabilityRows = computed(() => {
  const registry = diagnostics.value?.registry || {}
  const manifest = diagnostics.value?.manifest || {}
  return [
    {
      label: t('plugin.devtools.fields.sdkVersion'),
      value: manifest.sdk_version || t('plugin.devtools.values.notDeclared'),
      status: manifest.sdk_version ? t('plugin.devtools.values.available') : t('plugin.devtools.values.notDeclared'),
      color: manifest.sdk_version ? 'success' : 'warning',
    },
    {
      label: t('plugin.devtools.fields.packageFormat'),
      value: manifest.package_format || 1,
      status: Number(manifest.package_format || 1) >= 2 ? t('plugin.devtools.values.supported') : t('plugin.devtools.values.legacy'),
      color: Number(manifest.package_format || 1) >= 2 ? 'success' : 'warning',
    },
    { label: t('plugin.devtools.registry.apiRoutes'), value: countSurface(registry.api_routes), status: t('plugin.devtools.tabs.probes'), color: 'primary' },
    { label: t('plugin.devtools.registry.pluginApis'), value: countSurface(registry.plugin_apis), status: t('plugin.devtools.tabs.hooks'), color: 'primary' },
    { label: t('plugin.devtools.registry.hooks'), value: countSurface(registry.plugin_hooks), status: t('plugin.devtools.tabs.hooks'), color: 'primary' },
    { label: t('plugin.devtools.registry.events'), value: countSurface(registry.event_definitions || registry.events), status: t('plugin.devtools.tabs.trace'), color: 'primary' },
    { label: t('plugin.devtools.registry.websocketRoutes'), value: countSurface(registry.websocket_routes), status: t('plugin.devtools.tabs.trace'), color: 'primary' },
    { label: t('plugin.devtools.registry.models'), value: countSurface(registry.database_models), status: t('plugin.devtools.tabs.models'), color: 'primary' },
    { label: t('plugin.devtools.registry.actions'), value: countSurface(registry.node_actions), status: t('plugin.devtools.tabs.actions'), color: 'primary' },
    { label: t('plugin.devtools.registry.components'), value: countSurface(registry.frontend_components), status: t('plugin.devtools.sections.publicComponents'), color: 'primary' },
    { label: t('plugin.devtools.sections.auditActions'), value: countSurface(registry.audit_actions), status: t('plugin.devtools.tabs.audit'), color: 'primary' },
  ]
})
const selectedHookPayloadSchema = computed(() =>
  normalizeSchema(selectedHookDefinition.value?.payload_schema || selectedHookDefinition.value?.request_schema || selectedHookDefinition.value?.arguments_schema),
)
const selectedActionPayloadSchema = computed(() =>
  normalizeSchema(selectedActionDefinition.value?.payload_schema || selectedActionDefinition.value?.request_schema || selectedActionDefinition.value?.arguments_schema),
)
const hookContractHint = computed(() => {
  if (!selectedHookDefinition.value || hasSchema(selectedHookPayloadSchema.value)) return ''
  return t('plugin.devtools.descriptions.missingCallableSchema')
})
const actionContractHint = computed(() => {
  if (!selectedActionDefinition.value || hasSchema(selectedActionPayloadSchema.value)) return ''
  return t('plugin.devtools.descriptions.missingCallableSchema')
})
const selectedApiRouteSchemaSummary = computed(() => {
  const route = selectedApiRoute.value
  if (!route) return []
  const requestBodyRequired = !['GET', 'HEAD', 'OPTIONS'].includes(apiMethod.value)
  return [
    { label: t('plugin.devtools.fields.requestSchema'), available: !requestBodyRequired || hasSchema(route.requestSchema), optional: !requestBodyRequired },
    { label: t('plugin.devtools.fields.querySchema'), available: hasSchema(route.querySchema) },
    { label: t('plugin.devtools.fields.responseSchema'), available: hasSchema(route.responseSchema) },
  ]
})
function schemaFields(schema: AnyObject): SchemaField[] {
  const properties = normalizeSchema(schema.properties)
  return Object.entries(properties).map(([name, meta]) => {
    const item = normalizeSchema(meta)
    return {
      name,
      type: Array.isArray(item.type) ? item.type.join(' | ') : item.type || '-',
      required: Array.isArray(schema.required) && schema.required.includes(name),
      example: item.example ?? item.default ?? '',
      enumValues: Array.isArray(item.enum) ? item.enum.map((entry) => String(entry)) : [],
      description: String(item.description || item.title || ''),
    }
  })
}
const selectedApiRequestFields = computed(() => schemaFields(selectedApiRoute.value?.requestSchema || {}))
const selectedApiQueryFields = computed(() => schemaFields(selectedApiRoute.value?.querySchema || {}))
const apiProbeContractHint = computed(() => {
  const route = selectedApiRoute.value
  if (!route) return ''
  const missing = selectedApiRouteSchemaSummary.value
    .filter((item) => !item.available)
    .map((item) => item.label)
  if (!missing.length) return ''
  return t('plugin.devtools.descriptions.missingApiSchema', { fields: missing.join(' / ') })
})
const diagnosticsIssues = computed(() => {
  const payload = diagnostics.value || {}
  const registry = payload.registry || {}
  const manifest = payload.manifest || {}
  const issues: AnyObject[] = []
  if (!manifest.sdk_version) {
    issues.push({ code: 'SDK', message: t('plugin.devtools.values.sdkVersionMissing') })
  }
  if (Number(manifest.package_format || 1) < 2) {
    issues.push({ code: 'PACKAGE', message: t('plugin.devtools.values.packageFormatLegacy') })
  }
  const routes = objectArray(registry.api_routes)
  const missingResponseSchema = routes.filter((route) => !hasSchema(route.response_schema)).length
  const missingRequestSchema = routes.filter((route) =>
    normalizeRouteMethods(route.methods).some((method) => !['GET', 'HEAD', 'OPTIONS'].includes(method))
    && !hasSchema(route.request_schema || route.body_schema),
  ).length
  if (missingResponseSchema) {
    issues.push({ code: 'API_SCHEMA', message: t('plugin.devtools.values.routesMissingResponseSchema', { count: missingResponseSchema }) })
  }
  if (missingRequestSchema) {
    issues.push({ code: 'API_SCHEMA', message: t('plugin.devtools.values.routesMissingRequestSchema', { count: missingRequestSchema }) })
  }
  return issues
})
const diagnosticsActions = computed(() => {
  const payload = diagnostics.value || {}
  const registry = payload.registry || {}
  const manifest = payload.manifest || {}
  const actions: AnyObject[] = []
  if (!manifest.sdk_version) {
    actions.push({ icon: 'mdi-file-document-edit-outline', title: t('plugin.devtools.actions.fixSdkVersion'), detail: t('plugin.devtools.actions.fixSdkVersionDetail') })
  }
  if (Number(manifest.package_format || 1) < 2) {
    actions.push({ icon: 'mdi-package-variant-closed-check', title: t('plugin.devtools.actions.upgradePackageFormat'), detail: t('plugin.devtools.actions.upgradePackageFormatDetail') })
  }
  const routes = objectArray(registry.api_routes)
  const missingSchemas = routes.filter((route) => !hasSchema(route.response_schema) || (
    normalizeRouteMethods(route.methods).some((method) => !['GET', 'HEAD', 'OPTIONS'].includes(method))
    && !hasSchema(route.request_schema || route.body_schema)
  ))
  if (missingSchemas.length) {
    actions.push({ icon: 'mdi-api', title: t('plugin.devtools.actions.completeApiContracts'), detail: t('plugin.devtools.actions.completeApiContractsDetail', { count: missingSchemas.length }) })
  }
  if (payload.runtime_usage?.truncated || registry.hook_scan?.truncated) {
    actions.push({ icon: 'mdi-file-search-outline', title: t('plugin.devtools.actions.narrowScanScope'), detail: t('plugin.devtools.actions.narrowScanScopeDetail') })
  }
  if (!actions.length) {
    actions.push({ icon: 'mdi-check-circle-outline', title: t('plugin.devtools.actions.noBlockingIssues'), detail: t('plugin.devtools.actions.noBlockingIssuesDetail') })
  }
  return actions
})
const resultIssues = computed(() => {
  const payload = resultPayload.value || {}
  const candidates = [
    payload.plugin?.validation_errors,
    resultTitle.value === 'diagnostics' ? diagnosticsIssues.value : [],
    payload.issues,
    payload.warnings,
    payload.report?.issues,
    payload.result?.warnings,
    payload.result?.issues,
    payload.job?.result?.warnings,
    payload.job?.result?.issues,
    payload.job?.result?.report?.issues,
  ]
  return candidates.flatMap((items) => Array.isArray(items) ? items : []).filter(Boolean).slice(0, 8)
})
const resultActionItems = computed(() => resultTitle.value === 'diagnostics' ? diagnosticsActions.value : [])
const resultFacts = computed(() => {
  const payload = resultPayload.value || {}
  const job = payload.job || {}
  const plugin = payload.plugin || {}
  const registry = payload.registry || {}
  const pagination = payload.pagination || payload.result?.pagination || payload.job?.result?.pagination
  return [
    { label: t('plugin.devtools.fields.pluginStatus'), value: plugin.status || '' },
    { label: t('plugin.devtools.fields.validationStatus'), value: plugin.validation_status || '' },
    { label: 'API', value: Array.isArray(registry.api_routes) ? registry.api_routes.length : '' },
    { label: t('plugin.devtools.labels.models'), value: Array.isArray(registry.database_models) ? registry.database_models.length : '' },
    { label: t('plugin.devtools.labels.hooks'), value: Array.isArray(registry.plugin_hooks) ? registry.plugin_hooks.length : '' },
    { label: t('plugin.devtools.registry.events'), value: Array.isArray(registry.event_definitions) ? registry.event_definitions.length : registry.events ?? '' },
    { label: t('common.fields.status'), value: job.status || payload.status || (payload.valid === false ? 'failed' : payload.valid === true ? 'passed' : '') },
    { label: t('plugin.devtools.fields.jobType'), value: job.job_type || payload.command || payload.report?.command || '' },
    { label: t('plugin.devtools.fields.testTarget'), value: payload.target || payload.result?.target || '' },
    { label: t('plugin.devtools.fields.total'), value: pagination?.total ?? '' },
  ].filter((item) => item.value !== '' && item.value !== undefined && item.value !== null)
})
const resultKeyValues = computed(() => {
  const payload = resultPayload.value || {}
  const storage = normalizeSchema(payload.storage)
  const streams = objectArray(payload.streams)
  const firstStream = streams[0] || {}
  const frames = objectArray(payload.frames)
  const firstFrame = frames[0] || null
  const entries = objectArray(payload.entries || payload.maps || payload.source_map_index?.entries || payload.source_map_index?.maps)
  const pairs = [
    { key: 'ok', value: payload.ok },
    { key: 'routePath', value: payload.route_path },
    { key: 'method', value: payload.method },
    { key: 'via', value: payload.via },
    { key: 'streamId', value: payload.stream_id || firstStream.stream_id },
    { key: 'streamCount', value: streams.length || '' },
    { key: 'ticket', value: payload.ticket },
    { key: 'redacted', value: payload.redacted },
    { key: 'prefix', value: payload.prefix ?? storage.prefix },
    { key: 'objectCount', value: payload.object_count ?? storage.object_count },
    { key: 'sensitiveValuesReturned', value: payload.sensitive_values_returned ?? storage.returns_sensitive_values },
    { key: 'buildId', value: payload.build_id },
    { key: 'packageHash', value: payload.package_hash },
    { key: 'sourceEntries', value: entries.length || '' },
    { key: 'dryRun', value: payload.dry_run },
    { key: 'message', value: payload.message || storage.note },
    { key: 'source', value: firstFrame ? `${firstFrame.file || firstFrame.source?.file || '-'}:${firstFrame.line || firstFrame.source?.line || '-'}` : '' },
  ]
  return pairs
    .filter((item) => item.value !== '' && item.value !== undefined && item.value !== null)
    .map((item) => ({ label: resultFieldLabel(item.key), value: formatResultValue(item.value) }))
})
function responseData<T = AnyObject>(response: any, fallback: T): T {
  if (response?.data !== undefined) return response.data as T
  return fallback
}

function objectArray(value: unknown): AnyObject[] {
  return Array.isArray(value) ? value.filter((item): item is AnyObject => !!item && typeof item === 'object' && !Array.isArray(item)) : []
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item || '').trim()).filter(Boolean) : []
}

function setActionLoading(key: string, value: boolean) {
  actionLoading.value = { ...actionLoading.value, [key]: value }
}

function normalizeRoutePath(path: unknown) {
  const text = String(path || '').trim().replace(/^\/+/, '')
  return text || 'health'
}

function normalizeRouteMethods(methods: unknown): string[] {
  if (!Array.isArray(methods) || !methods.length) return ['GET']
  return [...new Set(methods.map((method) => String(method || '').toUpperCase()).filter(Boolean))]
}

function normalizeSchema(schema: unknown): AnyObject {
  return schema && typeof schema === 'object' && !Array.isArray(schema) ? schema as AnyObject : {}
}

function hasSchema(schema: unknown) {
  return !!schema && typeof schema === 'object' && !Array.isArray(schema) && Object.keys(schema as AnyObject).length > 0
}

function schemaExample(schema: AnyObject | undefined, fieldName = ''): any {
  if (!hasSchema(schema)) return {}
  const raw = schema as AnyObject
  if (raw.example !== undefined) return raw.example
  if (raw.default !== undefined) return raw.default
  const type = Array.isArray(raw.type) ? raw.type[0] : raw.type
  if (raw.enum && Array.isArray(raw.enum) && raw.enum.length) return raw.enum[0]
  if (raw.const !== undefined) return raw.const
  if (type === 'array') return [schemaExample(normalizeSchema(raw.items), fieldName)]
  if (type === 'integer' || type === 'number') return 0
  if (type === 'boolean') return false
  if (type === 'string') {
    if (raw.format === 'uuid' || fieldName.endsWith('_id') || fieldName === 'id') return `demo-${fieldName || 'id'}`
    if (raw.format === 'date-time') return '2026-01-01T00:00:00Z'
    if (raw.format === 'date') return '2026-01-01'
    return raw.minLength ? 'value' : ''
  }
  const properties = normalizeSchema(raw.properties)
  if (Object.keys(properties).length) {
    return Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, schemaExample(normalizeSchema(value), key)]))
  }
  return {}
}

function applyApiSchemaExamples(option: ApiRouteOption | null) {
  if (!option) return
  apiPayloadFieldValues.value = Object.fromEntries(
    schemaFields(option.requestSchema || {}).map((field) => [field.name, field.example]),
  )
  apiQueryFieldValues.value = Object.fromEntries(
    schemaFields(option.querySchema || {}).map((field) => [field.name, field.example]),
  )
  if (!Object.keys(apiPayloadFieldValues.value).length) {
    apiPayloadFieldValues.value = schemaExample(option.requestSchema)
  }
  if (!Object.keys(apiQueryFieldValues.value).length) {
    apiQueryFieldValues.value = schemaExample(option.querySchema)
  }
  syncApiPayloadJson()
  syncApiQueryJson()
}

function isBooleanField(field: SchemaField) {
  return field.type.split('|').map((item) => item.trim()).includes('boolean')
}

function isNumberField(field: SchemaField) {
  const types = field.type.split('|').map((item) => item.trim())
  return types.includes('integer') || types.includes('number')
}

function isJsonField(field: SchemaField) {
  const types = field.type.split('|').map((item) => item.trim())
  return types.includes('object') || types.includes('array')
}

function schemaFieldKind(field: SchemaField) {
  if (isBooleanField(field)) return t('plugin.devtools.values.booleanField')
  if (isNumberField(field)) return t('plugin.devtools.values.numberField')
  if (isJsonField(field)) return t('plugin.devtools.values.jsonField')
  if (field.enumValues.length) return t('plugin.devtools.values.enumField')
  return t('plugin.devtools.values.textField')
}

function coerceSchemaFieldValue(field: SchemaField, value: unknown): unknown {
  if (isBooleanField(field)) return Boolean(value)
  if (isNumberField(field)) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  if (isJsonField(field) && typeof value === 'string') {
    const text = value.trim()
    if (!text) return field.type.includes('array') ? [] : {}
    try {
      return JSON.parse(text)
    } catch {
      return value
    }
  }
  return value
}

function formatSchemaInputValue(value: unknown): string {
  if (Array.isArray(value) || (value && typeof value === 'object')) return JSON.stringify(value, null, 2)
  return value === null || value === undefined ? '' : String(value)
}

function setApiSchemaField(target: 'payload' | 'query', field: SchemaField, value: unknown) {
  const source = target === 'payload' ? apiPayloadFieldValues : apiQueryFieldValues
  source.value = {
    ...source.value,
    [field.name]: coerceSchemaFieldValue(field, value),
  }
  if (target === 'payload') syncApiPayloadJson()
  else syncApiQueryJson()
}

function syncApiPayloadJson() {
  apiPayloadText.value = JSON.stringify(apiPayloadFieldValues.value || {}, null, 2)
}

function syncApiQueryJson() {
  apiQueryText.value = JSON.stringify(apiQueryFieldValues.value || {}, null, 2)
}

function extractRouteParams(path: string): RoutePathParam[] {
  const params: RoutePathParam[] = []
  const seen = new Set<string>()
  const add = (name: string, token: string, type = 'str') => {
    if (!name || seen.has(name)) return
    seen.add(name)
    params.push({ name, token, type })
  }
  for (const match of path.matchAll(/<(?:(\w+):)?(\w+)>/g)) {
    add(match[2], match[0], match[1] || 'str')
  }
  for (const match of path.matchAll(/\{(\w+)\}/g)) {
    add(match[1], match[0])
  }
  for (const match of path.matchAll(/(^|\/):(\w+)/g)) {
    add(match[2], `:${match[2]}`)
  }
  return params
}

function defaultParamValue(param: RoutePathParam) {
  if (param.type === 'uuid') return '00000000-0000-0000-0000-000000000001'
  if (param.type === 'int') return '1'
  if (param.name.endsWith('_id') || param.name === 'id') return `demo-${param.name}`
  return `demo-${param.name || 'value'}`
}

function syncRouteParamDefaults(params = apiRouteParams.value) {
  const next: Record<string, string> = {}
  for (const param of params) {
    next[param.name] = apiPathParams.value[param.name] || defaultParamValue(param)
  }
  apiPathParams.value = next
}

function resolveRoutePath(path: string, params: Record<string, string>) {
  let resolved = normalizeRoutePath(path)
  for (const param of extractRouteParams(resolved)) {
    const value = encodeURIComponent(params[param.name] || defaultParamValue(param))
    resolved = resolved.split(param.token).join(value)
  }
  return resolved
}

function fieldType(column: AnyObject) {
  return column.declared?.type || column.type || column.type_code || '-'
}

function fieldBadges(column: AnyObject) {
  const badges = []
  if (column.primary_key) badges.push(t('plugin.devtools.values.primaryKey'))
  if (column.unique || column.declared?.unique) badges.push(t('plugin.devtools.values.unique'))
  if (column.indexed || column.declared?.index) badges.push(t('plugin.devtools.values.indexed'))
  if ((Array.isArray(column.foreign_keys) && column.foreign_keys.length) || column.declared?.foreign_key) badges.push(t('plugin.devtools.values.foreignKey'))
  if (column.declared?.null || column.null_ok) badges.push(t('plugin.devtools.values.nullable'))
  return badges
}

function fieldRelation(column: AnyObject) {
  const foreignKeys = Array.isArray(column.foreign_keys) ? column.foreign_keys : []
  const declaredForeignKey = column.declared?.foreign_key
  const relationRows = modelRelations.value.filter((relation) => relation.field === column.name)
  if (relationRows.length) {
    return relationRows
      .map((item) => `${item.table || item.to || '-'}${item.column ? `.${item.column}` : ''}${item.inferred ? ` · ${t('plugin.devtools.values.inferred')}` : ''}`)
      .join(', ')
  }
  const declaredTargets = declaredForeignKey
    ? [{ table: declaredForeignKey.to || declaredForeignKey.model || declaredForeignKey.table || '', column: declaredForeignKey.field || declaredForeignKey.column || '' }]
    : []
  const targets = [...foreignKeys, ...declaredTargets].filter((item) => item.table || item.column || item.to)
  if (!targets.length) return ''
  return targets
    .map((item) => `${item.table || item.to || '-'}${item.column ? `.${item.column}` : ''}${item.inferred ? ` · ${t('plugin.devtools.values.inferred')}` : ''}`)
    .join(', ')
}

function relationTarget(relation: AnyObject) {
  const target = relation.table || relation.to || '-'
  return `${target}${relation.column ? `.${relation.column}` : ''}`
}

async function setModelPage(page: unknown) {
  modelPage.value = Math.min(Math.max(Number(page) || 1, 1), modelPagination.value.maxPage)
  await loadModelRows()
}

async function setModelPageSize(size: unknown) {
  modelPageSize.value = Number(size) || 25
  modelPage.value = 1
  await loadModelRows()
}

async function setAuditPage(page: unknown) {
  auditPage.value = Math.min(Math.max(Number(page) || 1, 1), auditPagination.value.maxPage)
  await loadAuditRows()
}

async function setAuditPageSize(size: unknown) {
  auditPageSize.value = Number(size) || 25
  auditPage.value = 1
  await loadAuditRows()
}

function applyApiRouteOption(option: ApiRouteOption | null) {
  if (!option) return
  apiRoutePath.value = option.path
  apiMethod.value = option.methods.includes(apiMethod.value) ? apiMethod.value : option.methods[0] || 'GET'
  syncRouteParamDefaults(extractRouteParams(option.path))
  applyApiSchemaExamples(option)
}

function applyHookPayloadExample() {
  hookPayloadText.value = JSON.stringify(schemaExample(selectedHookPayloadSchema.value), null, 2)
}

function applyActionPayloadExample() {
  actionPayloadText.value = JSON.stringify(schemaExample(selectedActionPayloadSchema.value), null, 2)
}

function ensureApiRouteSelection() {
  if (!apiRouteOptions.value.length) return
  if (!selectedApiRouteKey.value || !apiRouteOptions.value.some((item) => item.value === selectedApiRouteKey.value)) {
    selectedApiRouteKey.value = apiRouteOptions.value[0].value
    applyApiRouteOption(apiRouteOptions.value[0])
  }
}

function parseJsonObject(raw: string): AnyObject {
  const text = raw.trim()
  if (!text) return {}
  const parsed = JSON.parse(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(t('plugin.devtools.messages.jsonObjectRequired'))
  }
  return parsed
}

function formatPluginStatus(status?: string) {
  const key = String(status || '').trim()
  if (!key) return '-'
  if (['enabled', 'disabled', 'error', 'unknown', 'uninstalling'].includes(key)) {
    return t(`plugin.status.${key}`)
  }
  return key
}

function showResult(title: string, payload: AnyObject): number {
  resultRevision += 1
  resultTitle.value = title
  resultPayload.value = payload
  return resultRevision
}

function clearResult() {
  resultRevision += 1
  resultTitle.value = ''
  resultPayload.value = null
}

function isTerminalJobStatus(status: string) {
  return ['succeeded', 'failed', 'cancelled'].includes(String(status || ''))
}

function clearJobPollTimers() {
  while (jobPollTimers.length) {
    const timer = jobPollTimers.pop()
    if (timer !== undefined) window.clearTimeout(timer)
  }
}

async function pollDevtoolsJob(jobId: string, expectedResultRevision: number, attempt = 0) {
  if (!jobId || attempt > 8) return
  try {
    const response = await getPluginDevtoolsJobApi(jobId)
    const data = responseData<AnyObject>(response, {})
    const job = data.job || {}
    if (resultRevision !== expectedResultRevision) return
    const jobResultRevision = showResult(`job:${job.job_type || 'devtools'}:${job.status || 'unknown'}`, data)
    if (!isTerminalJobStatus(job.status)) {
      const timer = window.setTimeout(() => {
        void pollDevtoolsJob(jobId, jobResultRevision, attempt + 1)
      }, 1500)
      jobPollTimers.push(timer)
      return
    }
    await loadDiagnostics({ showPanelResult: false })
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.jobRefreshFailed'))
  }
}

async function loadPlugins() {
  loading.value = true
  try {
    const [pluginRes, catalogRes] = await Promise.all([
      getPluginsApi(),
      getPluginDevtoolsCatalogApi(),
    ])
    plugins.value = responseData<PluginRow[]>(pluginRes, [])
    catalog.value = responseData<AnyObject>(catalogRes, {})
    if (!selectedPluginId.value && plugins.value.length) {
      selectedPluginId.value = String(plugins.value[0].id || '')
    }
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.loadFailed'))
  } finally {
    loading.value = false
  }
}

async function loadDiagnostics(options: { showPanelResult?: boolean } = {}) {
  const pluginId = activePluginId.value
  if (!pluginId) return
  const showPanelResult = options.showPanelResult === true
  const requestToken = ++diagnosticsRequestToken
  setActionLoading('diagnostics', true)
  try {
    const response = await getPluginDevtoolsDiagnosticsApi(pluginId)
    if (pluginId !== activePluginId.value || requestToken !== diagnosticsRequestToken) return
    diagnostics.value = responseData<AnyObject>(response, {})
    ensureApiRouteSelection()
    ensureDevtoolsSelections()
    if (showPanelResult) showResult('diagnostics', diagnostics.value)
  } catch (error) {
    if (pluginId !== activePluginId.value || requestToken !== diagnosticsRequestToken) return
    showRequestError(message, null, error, t('plugin.devtools.messages.diagnosticsLoadFailed'))
  } finally {
    if (requestToken === diagnosticsRequestToken) {
      setActionLoading('diagnostics', false)
    }
  }
}

function ensureDevtoolsSelections() {
  if (!modelOptions.value.some((item) => item.value === selectedModelName.value)) {
    selectedModelName.value = modelOptions.value[0]?.value || ''
  }
  if (!hookOptions.value.some((item) => item.value === selectedHookName.value)) {
    selectedHookName.value = hookOptions.value[0]?.value || ''
  }
  if (!actionOptions.value.some((item) => item.value === selectedActionName.value)) {
    selectedActionName.value = actionOptions.value[0]?.value || ''
  }
}

async function loadModelRows() {
  const pluginId = activePluginId.value
  const modelName = selectedModelName.value
  if (!pluginId || !modelName) return
  if (!modelOptions.value.some((item) => item.value === modelName)) return
  const requestToken = ++modelRowsRequestToken
  setActionLoading('model-rows', true)
  try {
    const response = await getPluginDevtoolsModelRowsApi(pluginId, modelName, {
      page: modelPage.value,
      pageSize: modelPageSize.value,
    })
    if (
      pluginId !== activePluginId.value
      || modelName !== selectedModelName.value
      || requestToken !== modelRowsRequestToken
    ) {
      return
    }
    modelRows.value = responseData<AnyObject>(response, {})
    showResult('model-rows', modelRows.value)
  } catch (error) {
    if (
      pluginId !== activePluginId.value
      || modelName !== selectedModelName.value
      || requestToken !== modelRowsRequestToken
    ) {
      return
    }
    showRequestError(message, null, error, t('plugin.devtools.messages.modelRowsLoadFailed'))
  } finally {
    if (requestToken === modelRowsRequestToken) {
      setActionLoading('model-rows', false)
    }
  }
}

async function loadAuditRows() {
  const pluginId = activePluginId.value
  if (!pluginId) return
  const requestToken = ++auditRowsRequestToken
  setActionLoading('audit-rows', true)
  try {
    const response = await getPluginDevtoolsAuditApi(pluginId, {
      page: auditPage.value,
      pageSize: auditPageSize.value,
    })
    if (pluginId !== activePluginId.value || requestToken !== auditRowsRequestToken) return
    auditRows.value = responseData<AnyObject>(response, {})
    showResult('audit', auditRows.value)
  } catch (error) {
    if (pluginId !== activePluginId.value || requestToken !== auditRowsRequestToken) return
    showRequestError(message, null, error, t('plugin.devtools.messages.auditLoadFailed'))
  } finally {
    if (requestToken === auditRowsRequestToken) {
      setActionLoading('audit-rows', false)
    }
  }
}

async function runHookProbe() {
  if (!activePluginId.value || !selectedHookName.value) return
  setActionLoading('hook-probe', true)
  try {
    const response = await probePluginHookApi(activePluginId.value, {
      hook_name: selectedHookName.value,
      payload: parseJsonObject(hookPayloadText.value),
      confirm: hookConfirm.value,
    })
    showResult('hook-probe', responseData<AnyObject>(response, {}))
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.hookProbeFailed'))
  } finally {
    setActionLoading('hook-probe', false)
  }
}

async function runActionProbe() {
  if (!activePluginId.value || !selectedActionName.value) return
  setActionLoading('action-probe', true)
  try {
    const response = await probePluginActionApi(activePluginId.value, {
      action_name: selectedActionName.value,
      payload: parseJsonObject(actionPayloadText.value),
      confirm: actionConfirm.value,
    })
    showResult('action-probe', responseData<AnyObject>(response, {}))
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.actionProbeFailed'))
  } finally {
    setActionLoading('action-probe', false)
  }
}

async function runDevtoolsCommand(command: 'validate' | 'test' | 'analyze' | 'profile') {
  if (!activePluginId.value) return
  setActionLoading(command, true)
  try {
    const calls = {
      validate: () => validatePluginDevtoolsApi(activePluginId.value),
      test: () => testPluginDevtoolsApi(activePluginId.value, testTarget.value),
      analyze: () => analyzePluginDevtoolsApi(activePluginId.value),
      profile: () => profilePluginDevtoolsApi(activePluginId.value),
    }
    const response = await calls[command]()
    const data = responseData<AnyObject>(response, {})
    const commandResultRevision = showResult(command, data)
    const jobId = data.job?.job_id
    if (jobId) {
      const timer = window.setTimeout(() => {
        void pollDevtoolsJob(jobId, commandResultRevision)
      }, 800)
      jobPollTimers.push(timer)
    }
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.commandFailed'))
  } finally {
    setActionLoading(command, false)
  }
}

async function createTraceSession() {
  if (!activePluginId.value) return
  setActionLoading('trace-create', true)
  try {
    const response = await createPluginTraceSessionApi(activePluginId.value, {
      scopes: traceScopes.value,
      redaction_level: 'strict',
      ttl_seconds: 900,
      idempotency_key: `ui-${Date.now()}`,
    })
    const data = responseData<AnyObject>(response, {})
    activeTraceSession.value = data.trace_session?.session_id || ''
    showResult('trace-session', data)
    await loadTraceEvents()
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.traceCreateFailed'))
  } finally {
    setActionLoading('trace-create', false)
  }
}

async function closeTraceSession(sessionId: string) {
  if (!activePluginId.value || !sessionId) return
  setActionLoading(`trace-close-${sessionId}`, true)
  try {
    const response = await closePluginTraceSessionApi(activePluginId.value, sessionId)
    showResult('trace-close', responseData<AnyObject>(response, {}))
    await loadTraceEvents()
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.traceCloseFailed'))
  } finally {
    setActionLoading(`trace-close-${sessionId}`, false)
  }
}

async function loadTraceEvents() {
  if (!activePluginId.value) return
  setActionLoading('trace-list', true)
  try {
    const response = await getPluginTraceEventsApi(activePluginId.value, {
      session_id: activeTraceSession.value,
      limit: 200,
    })
    const data = responseData<AnyObject>(response, {})
    traceEvents.value = Array.isArray(data.events) ? data.events : []
    traceSessions.value = Array.isArray(data.sessions) ? data.sessions : []
    showResult('trace-events', data)
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.traceLoadFailed'))
  } finally {
    setActionLoading('trace-list', false)
  }
}

async function runApiProbe() {
  if (!activePluginId.value) return
  setActionLoading('api-probe', true)
  try {
    const response = await probePluginApiApi(activePluginId.value, {
      route_path: resolvedApiRoutePath.value,
      method: apiMethod.value,
      payload: parseJsonObject(apiPayloadText.value),
      query: parseJsonObject(apiQueryText.value),
      confirm: apiConfirm.value,
    })
    showResult('api-probe', responseData<AnyObject>(response, {}))
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.apiProbeFailed'))
  } finally {
    setActionLoading('api-probe', false)
  }
}

async function runStreamProbe() {
  if (!activePluginId.value) return
  setActionLoading('stream-probe', true)
  try {
    const response = await probePluginStreamApi(activePluginId.value, streamId.value)
    showResult('stream-probe', responseData<AnyObject>(response, {}))
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.streamProbeFailed'))
  } finally {
    setActionLoading('stream-probe', false)
  }
}

async function runStorageProbe() {
  if (!activePluginId.value) return
  setActionLoading('storage-probe', true)
  try {
    const response = await probePluginStorageApi(activePluginId.value, storagePrefix.value)
    showResult('storage-probe', responseData<AnyObject>(response, {}))
  } catch (error) {
    showRequestError(message, null, error, t('plugin.devtools.messages.storageProbeFailed'))
  } finally {
    setActionLoading('storage-probe', false)
  }
}

watch(selectedPluginId, () => {
  diagnosticsRequestToken += 1
  modelRowsRequestToken += 1
  auditRowsRequestToken += 1
  setActionLoading('diagnostics', false)
  setActionLoading('model-rows', false)
  setActionLoading('audit-rows', false)
  clearJobPollTimers()
  diagnostics.value = null
  traceSessions.value = []
  traceEvents.value = []
  activeTraceSession.value = ''
  selectedApiRouteKey.value = ''
  selectedModelName.value = ''
  modelRows.value = null
  modelPage.value = 1
  modelPageSize.value = 25
  auditRows.value = null
  auditPage.value = 1
  auditPageSize.value = 25
  selectedHookName.value = ''
  selectedActionName.value = ''
  clearResult()
  if (selectedPluginId.value) {
    void loadDiagnostics({ showPanelResult: false })
    if (tab.value === 'audit') void loadAuditRows()
  }
})

watch(selectedApiRouteKey, (value) => {
  applyApiRouteOption(apiRouteOptions.value.find((item) => item.value === value) || null)
})

watch(apiMethod, () => {
  applyApiSchemaExamples(selectedApiRoute.value)
})

watch(apiRoutePath, () => {
  syncRouteParamDefaults()
})

watch(tab, (value) => {
  clearResult()
  if (value === 'models') {
    ensureDevtoolsSelections()
    if (selectedModelName.value && modelOptions.value.length) {
      void loadModelRows()
    }
  }
  if (value === 'audit') {
    void loadAuditRows()
  }
})

watch(selectedModelName, () => {
  modelPage.value = 1
  if (tab.value === 'models') void loadModelRows()
})

watch(selectedHookName, () => {
  applyHookPayloadExample()
})

watch(selectedActionName, () => {
  applyActionPayloadExample()
})

onMounted(async () => {
  await loadPlugins()
  await loadDiagnostics({ showPanelResult: false })
})

onBeforeUnmount(() => {
  clearJobPollTimers()
})
</script>

<template>
  <section class="sm-page sm-page--wide plugin-devtools">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-tools</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ t('plugin.devtools.title') }}</h1>
        </div>
      </div>
      <div class="plugin-devtools__header-actions">
        <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="loadPlugins">{{ t('common.actions.refresh') }}</v-btn>
        <v-btn variant="text" prepend-icon="mdi-puzzle" @click="router.push('/plugins')">{{ t('routes.plugins') }}</v-btn>
      </div>
    </header>

    <div class="plugin-devtools__grid">
      <aside class="sm-panel plugin-devtools__plugins">
        <div class="sm-panel__header">
          <div>
            <h2 class="sm-panel__title">{{ t('plugin.devtools.plugins') }}</h2>
            <p class="sm-panel__subtitle">{{ filteredPlugins.length }} / {{ plugins.length }}</p>
          </div>
        </div>
        <div class="sm-panel__body">
          <v-text-field
            v-model="search"
            density="compact"
            variant="outlined"
            prepend-inner-icon="mdi-magnify"
            hide-details
            :label="t('common.actions.search')"
          />
          <v-list class="plugin-devtools__plugin-list" density="compact" nav>
            <v-list-item
              v-for="plugin in filteredPlugins"
              :key="plugin.id"
              :active="plugin.id === selectedPluginId"
              @click="selectedPluginId = String(plugin.id || '')"
            >
              <template #prepend>
                <v-icon>mdi-puzzle-outline</v-icon>
              </template>
              <v-list-item-title>{{ plugin.name || plugin.id }}</v-list-item-title>
              <v-list-item-subtitle>{{ plugin.id }} · {{ plugin.version || '-' }}</v-list-item-subtitle>
              <template #append>
                <v-chip size="x-small" :color="plugin.status === 'enabled' ? 'success' : 'grey'" variant="tonal">
                  {{ formatPluginStatus(plugin.status) }}
                </v-chip>
              </template>
            </v-list-item>
          </v-list>
        </div>
      </aside>

      <main class="plugin-devtools__main">
        <section class="sm-panel plugin-devtools__workspace">
          <div class="plugin-devtools__workspace-top">
            <div class="sm-panel__header plugin-devtools__workspace-header">
              <div>
                <h2 class="sm-panel__title">{{ selectedPlugin?.name || selectedPlugin?.id || t('plugin.devtools.values.noPluginSelected') }}</h2>
                <p class="sm-panel__subtitle">{{ activePluginId }}</p>
              </div>
              <v-btn
                variant="tonal"
                prepend-icon="mdi-stethoscope"
                :disabled="!activePluginId"
                :loading="!!actionLoading.diagnostics"
                @click="loadDiagnostics"
              >
                {{ t('plugin.devtools.tabs.diagnostics') }}
              </v-btn>
            </div>

            <v-tabs v-model="tab" density="comfortable" color="primary" class="plugin-devtools__tabs" show-arrows>
              <v-tab value="diagnostics">{{ t('plugin.devtools.tabs.diagnostics') }}</v-tab>
              <v-tab value="models">{{ t('plugin.devtools.tabs.models') }}</v-tab>
              <v-tab value="audit">{{ t('plugin.devtools.tabs.audit') }}</v-tab>
              <v-tab value="hooks">{{ t('plugin.devtools.tabs.hooks') }}</v-tab>
              <v-tab value="actions">{{ t('plugin.devtools.tabs.actions') }}</v-tab>
              <v-tab value="commands">{{ t('plugin.devtools.tabs.commands') }}</v-tab>
              <v-tab value="trace">{{ t('plugin.devtools.tabs.trace') }}</v-tab>
              <v-tab value="probes">{{ t('plugin.devtools.tabs.probes') }}</v-tab>
            </v-tabs>
          </div>

          <div class="plugin-devtools__window">
            <section v-show="tab === 'diagnostics'" class="plugin-devtools__window-item">
              <div class="plugin-devtools__summary">
                <v-chip
                  v-for="item in diagnosticsSummary"
                  :key="item.label"
                  :color="item.color"
                  variant="tonal"
                  size="small"
                >
                  {{ item.label }}: {{ item.value }}
                </v-chip>
              </div>
              <div class="plugin-devtools__issue-list">
                <div v-for="item in diagnosticsActions" :key="item.title" class="plugin-devtools__issue-item">
                  <v-icon size="16">{{ item.icon }}</v-icon>
                  <strong>{{ item.title }}</strong>
                  <span>{{ item.detail }}</span>
                </div>
              </div>
              <div class="plugin-devtools__two-col">
                <section class="plugin-devtools__block">
                  <h3>{{ t('plugin.devtools.sections.capabilities') }}</h3>
                  <div class="plugin-devtools__capability-grid">
                    <div
                      v-for="item in diagnosticsCapabilityRows"
                      :key="item.label"
                      class="plugin-devtools__capability-item"
                    >
                      <span>{{ item.label }}</span>
                      <strong>{{ item.value }}</strong>
                      <v-chip size="x-small" :color="item.color" variant="tonal">{{ item.status }}</v-chip>
                    </div>
                  </div>
                </section>
                <section class="plugin-devtools__block">
                  <h3>{{ t('plugin.devtools.sections.registry') }}</h3>
                  <div class="plugin-devtools__table-scroll">
                    <v-table density="compact">
                      <tbody>
                        <tr>
                          <td>{{ t('plugin.devtools.registry.apiRoutes') }}</td>
                          <td>{{ diagnostics?.registry?.api_routes?.length || 0 }}</td>
                        </tr>
                        <tr>
                          <td>{{ t('plugin.devtools.registry.websocketRoutes') }}</td>
                          <td>{{ diagnostics?.registry?.websocket_routes?.length || 0 }}</td>
                        </tr>
                        <tr>
                          <td>{{ t('plugin.devtools.registry.events') }}</td>
                          <td>{{ diagnostics?.registry?.event_definitions?.length || diagnostics?.registry?.events || 0 }}</td>
                        </tr>
                        <tr>
                          <td>{{ t('plugin.devtools.registry.pluginApis') }}</td>
                          <td>{{ diagnostics?.registry?.plugin_apis?.length || 0 }}</td>
                        </tr>
                        <tr>
                          <td>{{ t('plugin.devtools.registry.hooks') }}</td>
                          <td>{{ diagnostics?.registry?.plugin_hooks?.length || 0 }}</td>
                        </tr>
                        <tr>
                          <td>{{ t('plugin.devtools.registry.models') }}</td>
                          <td>{{ diagnostics?.registry?.database_models?.length || 0 }}</td>
                        </tr>
                        <tr>
                          <td>{{ t('plugin.devtools.registry.actions') }}</td>
                          <td>{{ diagnostics?.registry?.node_actions?.length || 0 }}</td>
                        </tr>
                        <tr>
                          <td>{{ t('plugin.devtools.registry.components') }}</td>
                          <td>{{ diagnostics?.registry?.frontend_components || 0 }}</td>
                        </tr>
                      </tbody>
                    </v-table>
                  </div>
                </section>
              </div>
              <div class="plugin-devtools__two-col">
                <section class="plugin-devtools__block">
                  <div class="plugin-devtools__section-head">
                    <h3>{{ t('plugin.devtools.sections.frontendSdk') }}</h3>
                    <v-chip size="x-small" variant="tonal">{{ scannedFilesLabel }}</v-chip>
                  </div>
                  <div class="plugin-devtools__chip-list">
                    <v-chip v-for="name in actualFrontendSdk" :key="name" size="x-small" color="primary" variant="tonal">
                      {{ name }}
                    </v-chip>
                    <span v-if="!actualFrontendSdk.length" class="plugin-devtools__empty-inline">
                      {{ t('plugin.devtools.values.noDetectedUsage') }}
                    </span>
                  </div>
                </section>
                <section class="plugin-devtools__block">
                  <div class="plugin-devtools__section-head">
                    <h3>{{ t('plugin.devtools.sections.publicComponents') }}</h3>
                    <v-chip size="x-small" variant="tonal">{{ scannedFilesLabel }}</v-chip>
                  </div>
                  <div class="plugin-devtools__chip-list">
                    <v-chip v-for="name in actualFrontendUi" :key="name" size="x-small" color="primary" variant="tonal">
                      {{ name }}
                    </v-chip>
                    <span v-if="!actualFrontendUi.length" class="plugin-devtools__empty-inline">
                      {{ t('plugin.devtools.values.noDetectedUsage') }}
                    </span>
                  </div>
                </section>
              </div>
            </section>

            <section v-show="tab === 'models'" class="plugin-devtools__window-item">
              <div class="plugin-devtools__hint-panel">
                <h3>{{ t('plugin.devtools.sections.modelWorkbench') }}</h3>
                <p>{{ t('plugin.devtools.descriptions.modelWorkbench') }}</p>
              </div>
              <div class="plugin-devtools__command-row">
                <v-select
                  v-model="selectedModelName"
                  density="compact"
                  variant="outlined"
                  :label="t('plugin.devtools.fields.model')"
                  :items="modelOptions"
                  item-title="title"
                  item-value="value"
                  hide-details
                >
                  <template #selection="{ item }">
                    <span>{{ item.raw?.title || item.title }}</span>
                  </template>
                  <template #item="{ props, item }">
                    <v-list-item v-bind="props" :title="item.raw?.title || item.title" :subtitle="item.raw?.subtitle || ''" />
                  </template>
                </v-select>
                <v-btn variant="tonal" prepend-icon="mdi-database-search" :loading="!!actionLoading['model-rows']" @click="loadModelRows">{{ t('common.actions.refresh') }}</v-btn>
              </div>
              <div v-if="selectedModelDefinition" class="plugin-devtools__metadata-strip">
                <v-chip size="small" variant="tonal" color="primary">{{ selectedModelDefinition.name || selectedModelName }}</v-chip>
                <v-chip v-if="selectedModelDefinition.table" size="small" variant="tonal">{{ selectedModelDefinition.table }}</v-chip>
                <v-chip v-if="selectedModelDefinition.source" size="small" variant="tonal">{{ t('plugin.devtools.values.source', { source: selectedModelDefinition.source }) }}</v-chip>
                <v-chip size="small" variant="tonal">{{ t('plugin.devtools.values.fieldCount', { count: modelColumns.length }) }}</v-chip>
              </div>
              <div class="plugin-devtools__two-col">
                <section class="plugin-devtools__block">
                  <h3>{{ t('plugin.devtools.sections.modelFields') }}</h3>
                  <div class="plugin-devtools__table-scroll">
                    <v-table density="compact">
                      <thead>
                        <tr>
                          <th>{{ t('common.fields.name') }}</th>
                          <th>{{ t('common.fields.type') }}</th>
                          <th>{{ t('plugin.devtools.fields.constraints') }}</th>
                          <th>{{ t('plugin.devtools.fields.relation') }}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="column in modelColumns" :key="column.name">
                          <td>{{ column.name }}</td>
                          <td>{{ fieldType(column) }}</td>
                          <td>
                            <div class="plugin-devtools__chip-list plugin-devtools__chip-list--compact">
                              <v-chip v-for="badge in fieldBadges(column)" :key="badge" size="x-small" variant="tonal">{{ badge }}</v-chip>
                              <span v-if="!fieldBadges(column).length" class="plugin-devtools__empty-inline">-</span>
                            </div>
                          </td>
                          <td>{{ fieldRelation(column) || '-' }}</td>
                        </tr>
                        <tr v-if="!modelColumns.length">
                          <td colspan="4">{{ selectedModelDefinition ? t('plugin.devtools.values.tableUnavailable') : t('plugin.devtools.values.noItems') }}</td>
                        </tr>
                      </tbody>
                    </v-table>
                  </div>
                </section>
                <section class="plugin-devtools__block">
                  <h3>{{ t('plugin.devtools.sections.modelDefinition') }}</h3>
                  <div class="plugin-devtools__surface-list">
                    <div class="plugin-devtools__surface-item">
                      <strong>{{ t('plugin.devtools.fields.table') }}</strong>
                      <span>{{ modelRows?.table || selectedModelDefinition?.table || '-' }}</span>
                    </div>
                    <div class="plugin-devtools__surface-item">
                      <strong>{{ t('plugin.devtools.fields.source') }}</strong>
                      <span>{{ selectedModelDefinition?.source || '-' }}</span>
                    </div>
                    <div class="plugin-devtools__surface-item">
                      <strong>{{ t('plugin.devtools.fields.previewState') }}</strong>
                      <span>{{ modelRows?.available === false ? modelRows?.message : t('plugin.devtools.values.previewReady') }}</span>
                    </div>
                  </div>
                </section>
              </div>
              <section class="plugin-devtools__block plugin-devtools__data-block">
                <div class="plugin-devtools__section-head">
                  <h3>{{ t('plugin.devtools.sections.modelRelations') }}</h3>
                  <v-chip size="small" variant="tonal">{{ modelRelations.length }}</v-chip>
                </div>
                <div class="plugin-devtools__table-scroll">
                  <v-table density="compact">
                    <thead>
                      <tr>
                        <th>{{ t('plugin.devtools.fields.field') }}</th>
                        <th>{{ t('plugin.devtools.fields.target') }}</th>
                        <th>{{ t('plugin.devtools.fields.onDelete') }}</th>
                        <th>{{ t('plugin.devtools.fields.relationKind') }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="relation in modelRelations" :key="`${relation.field}:${relation.to}:${relation.table}`">
                        <td>{{ relation.field }}</td>
                        <td>{{ relationTarget(relation) }}</td>
                        <td>{{ relation.on_delete || '-' }}</td>
                        <td>{{ relation.inferred ? t('plugin.devtools.values.inferred') : t('plugin.devtools.values.declared') }}</td>
                      </tr>
                      <tr v-if="!modelRelations.length">
                        <td colspan="4">{{ t('plugin.devtools.values.noRelations') }}</td>
                      </tr>
                    </tbody>
                  </v-table>
                </div>
              </section>
              <section class="plugin-devtools__block plugin-devtools__data-block">
                <div class="plugin-devtools__section-head">
                  <h3>{{ t('plugin.devtools.sections.modelRows') }}</h3>
                  <div class="plugin-devtools__pager">
                    <v-select
                      v-model="modelPageSize"
                      class="plugin-devtools__page-size"
                      density="compact"
                      variant="outlined"
                      :items="pageSizeItems"
                      item-title="title"
                      item-value="value"
                      hide-details
                      @update:model-value="setModelPageSize"
                    />
                    <span>{{ t('plugin.devtools.values.totalRows', { total: modelPagination.total }) }}</span>
                    <span>{{ t('plugin.devtools.values.pageIndex', { page: modelPagination.page, max: modelPagination.maxPage }) }}</span>
                  </div>
                </div>
                <div class="plugin-devtools__table-scroll">
                  <v-table density="compact">
                    <thead>
                      <tr>
                        <th v-for="column in modelColumns" :key="column.name">{{ column.name }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(row, index) in modelDataRows" :key="index">
                        <td v-for="column in modelColumns" :key="column.name">{{ row[column.name] ?? '-' }}</td>
                      </tr>
                      <tr v-if="!modelDataRows.length">
                        <td :colspan="Math.max(modelColumns.length, 1)">{{ t('common.feedback.noData') }}</td>
                      </tr>
                    </tbody>
                  </v-table>
                </div>
                <v-pagination
                  v-model="modelPage"
                  density="comfortable"
                  :length="modelPagination.maxPage"
                  :total-visible="7"
                  :disabled="modelPagination.maxPage <= 1"
                  @update:model-value="setModelPage"
                />
              </section>
            </section>

            <section v-show="tab === 'audit'" class="plugin-devtools__window-item">
              <div class="plugin-devtools__hint-panel">
                <h3>{{ t('plugin.devtools.sections.auditWorkbench') }}</h3>
                <p>{{ t('plugin.devtools.descriptions.auditWorkbench') }}</p>
              </div>
              <div class="plugin-devtools__command-row">
                <v-chip size="small" variant="tonal">{{ auditRows?.module_prefix || '-' }}</v-chip>
                <v-btn variant="tonal" prepend-icon="mdi-shield-search" :loading="!!actionLoading['audit-rows']" @click="loadAuditRows">{{ t('common.actions.refresh') }}</v-btn>
              </div>
              <div class="plugin-devtools__two-col">
                <section class="plugin-devtools__block">
                  <h3>{{ t('plugin.devtools.sections.auditActions') }}</h3>
                  <div class="plugin-devtools__surface-list">
                    <div v-for="item in auditDefinitions" :key="`${item.module}:${item.action}`" class="plugin-devtools__surface-item">
                      <strong>{{ item.action || '-' }}</strong>
                      <span>{{ item.module || '-' }} · {{ item.description || t('common.fields.none') }}</span>
                    </div>
                    <p v-if="!auditDefinitions.length" class="plugin-devtools__hint">{{ t('plugin.devtools.values.noItems') }}</p>
                  </div>
                </section>
                <section class="plugin-devtools__block">
                  <div class="plugin-devtools__section-head">
                    <h3>{{ t('plugin.devtools.sections.auditRecords') }}</h3>
                    <div class="plugin-devtools__pager">
                      <v-select
                        v-model="auditPageSize"
                        class="plugin-devtools__page-size"
                        density="compact"
                        variant="outlined"
                        :items="pageSizeItems"
                        item-title="title"
                        item-value="value"
                        hide-details
                        @update:model-value="setAuditPageSize"
                      />
                      <span>{{ t('plugin.devtools.values.totalRows', { total: auditPagination.total }) }}</span>
                      <span>{{ t('plugin.devtools.values.pageIndex', { page: auditPagination.page, max: auditPagination.maxPage }) }}</span>
                    </div>
                  </div>
                  <div class="plugin-devtools__table-scroll">
                    <v-table density="compact">
                      <thead>
                        <tr>
                          <th>{{ t('common.fields.time') }}</th>
                          <th>{{ t('common.fields.actions') }}</th>
                          <th>{{ t('common.fields.description') }}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="row in auditDataRows" :key="row.id">
                          <td>{{ displayDateTime(row.time) }}</td>
                          <td>{{ row.action_id || row.action || '-' }}</td>
                          <td>{{ row.content || '-' }}</td>
                        </tr>
                        <tr v-if="!auditDataRows.length">
                          <td colspan="3">{{ t('common.feedback.noData') }}</td>
                        </tr>
                      </tbody>
                    </v-table>
                  </div>
                  <v-pagination
                    v-model="auditPage"
                    density="comfortable"
                    :length="auditPagination.maxPage"
                    :total-visible="7"
                    :disabled="auditPagination.maxPage <= 1"
                    @update:model-value="setAuditPage"
                  />
	                </section>
              </div>
            </section>

            <section v-show="tab === 'hooks'" class="plugin-devtools__window-item">
              <div class="plugin-devtools__hint-panel">
                <h3>{{ t('plugin.devtools.sections.hookWorkbench') }}</h3>
                <p>{{ t('plugin.devtools.descriptions.hookWorkbench') }}</p>
              </div>
              <section class="plugin-devtools__block">
                <v-select
                  v-model="selectedHookName"
                  density="compact"
                  variant="outlined"
                  :label="t('plugin.devtools.fields.hook')"
                  :items="hookOptions"
                  item-title="title"
                  item-value="value"
                  hide-details
                />
                <CodeEditor v-model="hookPayloadText" language="json" schema-id="plugin-devtools-payload" :label="t('plugin.devtools.fields.callablePayloadJson')" :height="200" />
                <div v-if="selectedHookDefinition" class="plugin-devtools__metadata-strip">
                  <v-chip size="small" variant="tonal" color="primary">{{ selectedHookDefinition.name }}</v-chip>
                  <v-chip v-if="selectedHookDefinition.source" size="small" variant="tonal">{{ t('plugin.devtools.values.source', { source: selectedHookDefinition.source }) }}</v-chip>
                  <v-chip size="small" :color="hasSchema(selectedHookPayloadSchema) ? 'success' : 'grey'" variant="tonal">
                    {{ t('plugin.devtools.fields.payloadSchema') }}:
                    {{ hasSchema(selectedHookPayloadSchema) ? t('plugin.devtools.values.available') : t('plugin.devtools.values.notDeclared') }}
                  </v-chip>
                </div>
                <p v-if="selectedHookDefinition?.description" class="plugin-devtools__hint">{{ selectedHookDefinition.description }}</p>
                <p v-if="hookContractHint" class="plugin-devtools__hint plugin-devtools__hint--warning">{{ hookContractHint }}</p>
                <div class="plugin-devtools__command-row">
                  <v-switch v-model="hookConfirm" density="compact" color="warning" :label="t('plugin.devtools.fields.confirmExecution')" hide-details />
                  <v-btn variant="text" prepend-icon="mdi-code-json" :disabled="!selectedHookName" @click="applyHookPayloadExample">{{ t('plugin.devtools.commands.fillExample') }}</v-btn>
                  <v-btn variant="tonal" prepend-icon="mdi-play-circle" :disabled="!selectedHookName" :loading="!!actionLoading['hook-probe']" @click="runHookProbe">{{ t('plugin.devtools.commands.runHookProbe') }}</v-btn>
                </div>
                <p v-if="!hookOptions.length" class="plugin-devtools__hint">{{ t('plugin.devtools.values.noPluginHooks') }}</p>
              </section>
            </section>

            <section v-show="tab === 'actions'" class="plugin-devtools__window-item">
              <div class="plugin-devtools__hint-panel">
                <h3>{{ t('plugin.devtools.sections.actionWorkbench') }}</h3>
                <p>{{ t('plugin.devtools.descriptions.actionWorkbench') }}</p>
              </div>
              <section class="plugin-devtools__block">
                <v-select
                  v-model="selectedActionName"
                  density="compact"
                  variant="outlined"
                  :label="t('plugin.devtools.fields.nodeAction')"
                  :items="actionOptions"
                  item-title="title"
                  item-value="value"
                  hide-details
                />
                <CodeEditor v-model="actionPayloadText" language="json" schema-id="plugin-devtools-payload" :label="t('plugin.devtools.fields.callablePayloadJson')" :height="200" />
                <div v-if="selectedActionDefinition" class="plugin-devtools__metadata-strip">
                  <v-chip size="small" variant="tonal" color="primary">{{ selectedActionDefinition.full_action || selectedActionDefinition.name }}</v-chip>
                  <v-chip v-if="selectedActionDefinition.needs_signature" size="small" variant="tonal" color="warning">{{ t('plugin.devtools.values.needsSignature') }}</v-chip>
                  <v-chip v-if="selectedActionDefinition.source" size="small" variant="tonal">{{ t('plugin.devtools.values.source', { source: selectedActionDefinition.source }) }}</v-chip>
                  <v-chip size="small" :color="hasSchema(selectedActionPayloadSchema) ? 'success' : 'grey'" variant="tonal">
                    {{ t('plugin.devtools.fields.payloadSchema') }}:
                    {{ hasSchema(selectedActionPayloadSchema) ? t('plugin.devtools.values.available') : t('plugin.devtools.values.notDeclared') }}
                  </v-chip>
                </div>
                <p v-if="selectedActionDefinition?.description" class="plugin-devtools__hint">{{ selectedActionDefinition.description }}</p>
                <p v-if="actionContractHint" class="plugin-devtools__hint plugin-devtools__hint--warning">{{ actionContractHint }}</p>
                <div class="plugin-devtools__command-row">
                  <v-switch v-model="actionConfirm" density="compact" color="warning" :label="t('plugin.devtools.fields.confirmExecution')" hide-details />
                  <v-btn variant="text" prepend-icon="mdi-code-json" :disabled="!selectedActionName" @click="applyActionPayloadExample">{{ t('plugin.devtools.commands.fillExample') }}</v-btn>
                  <v-btn variant="tonal" prepend-icon="mdi-console-network-outline" :disabled="!selectedActionName" :loading="!!actionLoading['action-probe']" @click="runActionProbe">{{ t('plugin.devtools.commands.runActionProbe') }}</v-btn>
                </div>
                <p v-if="!actionOptions.length" class="plugin-devtools__hint">{{ t('plugin.devtools.values.noNodeActions') }}</p>
              </section>
            </section>

            <section v-show="tab === 'commands'" class="plugin-devtools__window-item">
              <div class="plugin-devtools__command-row">
                <v-select
                  v-model="testTarget"
                  density="compact"
                  variant="outlined"
                  :label="t('plugin.devtools.fields.testTarget')"
                  :items="['all', 'unit', 'component', 'contract', 'e2e', 'security', 'a11y']"
                  hide-details
                />
                <v-btn variant="tonal" prepend-icon="mdi-check-decagram" :loading="!!actionLoading.validate" @click="runDevtoolsCommand('validate')">{{ t('plugin.devtools.commands.validate') }}</v-btn>
                <v-btn variant="tonal" prepend-icon="mdi-test-tube" :loading="!!actionLoading.test" @click="runDevtoolsCommand('test')">{{ t('plugin.devtools.commands.test') }}</v-btn>
                <v-btn variant="tonal" prepend-icon="mdi-chart-box-outline" :loading="!!actionLoading.analyze" @click="runDevtoolsCommand('analyze')">{{ t('plugin.devtools.commands.analyze') }}</v-btn>
                <v-btn variant="tonal" prepend-icon="mdi-speedometer" :loading="!!actionLoading.profile" @click="runDevtoolsCommand('profile')">{{ t('plugin.devtools.commands.profile') }}</v-btn>
              </div>
            </section>

            <section v-show="tab === 'trace'" class="plugin-devtools__window-item">
              <div class="plugin-devtools__command-row">
                <v-select
                  v-model="traceScopes"
                  density="compact"
                  variant="outlined"
                  :label="t('plugin.devtools.fields.scopes')"
                  multiple
                  chips
                  :items="traceScopeItems"
                  item-title="title"
                  item-value="value"
                  hide-details
                />
                <v-btn variant="tonal" prepend-icon="mdi-play-circle" :loading="!!actionLoading['trace-create']" @click="createTraceSession">{{ t('plugin.devtools.actions.startTrace') }}</v-btn>
                <v-btn variant="text" prepend-icon="mdi-format-list-bulleted" :loading="!!actionLoading['trace-list']" @click="loadTraceEvents">{{ t('common.actions.refresh') }}</v-btn>
              </div>
              <div class="plugin-devtools__table-scroll plugin-devtools__trace-table">
                <v-table density="compact">
                  <thead>
                    <tr>
                      <th>{{ t('plugin.devtools.fields.session') }}</th>
                      <th>{{ t('common.fields.status') }}</th>
                      <th>{{ t('plugin.devtools.fields.expires') }}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="session in traceSessions" :key="session.session_id">
                      <td>{{ session.session_id }}</td>
                      <td>{{ session.status }}</td>
                      <td>{{ displayDateTime(session.expires_at) }}</td>
                      <td class="text-right">
                        <v-btn
                          icon="mdi-close-circle-outline"
                          variant="text"
                          size="small"
                          :disabled="session.status !== 'active'"
                          :loading="!!actionLoading[`trace-close-${session.session_id}`]"
                          @click="closeTraceSession(session.session_id)"
                        />
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
              <div class="plugin-devtools__surface-list plugin-devtools__trace-events">
                <div v-for="(event, index) in traceEvents" :key="`${event.event_type || 'event'}-${index}`" class="plugin-devtools__surface-item">
                  <strong>{{ event.event_type || event.type || '-' }}</strong>
                  <span>{{ event.message || event.source || displayDateTime(event.created_at) }}</span>
                </div>
                <p v-if="!traceEvents.length" class="plugin-devtools__hint">{{ t('common.feedback.noData') }}</p>
              </div>
            </section>

            <section v-show="tab === 'probes'" class="plugin-devtools__window-item">
              <section class="plugin-devtools__block">
                <h3>{{ t('plugin.devtools.sections.apiProbe') }}</h3>
                <p class="plugin-devtools__hint">{{ t('plugin.devtools.descriptions.apiProbe') }}</p>
                <v-autocomplete
                  v-model="selectedApiRouteKey"
                  density="compact"
                  variant="outlined"
                  :label="t('plugin.devtools.fields.route')"
                  :items="apiRouteOptions"
                  item-title="title"
                  item-value="value"
                  hide-details
                >
                  <template #selection="{ item }">
                    <span>{{ item.raw?.title || item.title }}</span>
                  </template>
                  <template #item="{ props, item }">
                    <v-list-item v-bind="props" :title="item.raw?.title || item.title" :subtitle="item.raw?.subtitle || ''" />
                  </template>
                </v-autocomplete>
                <div v-if="selectedApiRoute" class="plugin-devtools__metadata-strip">
                  <v-chip v-for="method in selectedApiRoute.methods" :key="method" size="small" variant="tonal" color="primary">{{ method }}</v-chip>
                  <v-chip v-if="selectedApiRoute.requiredPermission" size="small" variant="tonal">{{ selectedApiRoute.requiredPermission }}</v-chip>
                  <v-chip v-if="selectedApiRoute.source" size="small" variant="tonal">{{ t('plugin.devtools.values.source', { source: selectedApiRoute.source }) }}</v-chip>
                  <v-chip v-for="item in selectedApiRouteSchemaSummary" :key="item.label" size="small" :color="item.available ? 'success' : 'grey'" variant="tonal">
                    {{ item.label }}: {{ item.optional ? t('plugin.devtools.values.notApplicable') : item.available ? t('plugin.devtools.values.available') : t('plugin.devtools.values.notDeclared') }}
                  </v-chip>
                </div>
                <p v-if="selectedApiRoute?.description" class="plugin-devtools__hint">{{ selectedApiRoute.description }}</p>
                <p v-if="apiProbeContractHint" class="plugin-devtools__hint plugin-devtools__hint--warning">{{ apiProbeContractHint }}</p>
                <div class="plugin-devtools__probe-grid">
                  <v-select v-model="apiMethod" density="compact" variant="outlined" :label="t('plugin.devtools.fields.method')" :items="apiMethodItems" hide-details />
                  <v-switch v-model="apiConfirm" density="compact" color="warning" :label="t('plugin.devtools.fields.confirm')" hide-details />
                  <v-btn variant="text" prepend-icon="mdi-code-json" :disabled="!selectedApiRoute" @click="applyApiSchemaExamples(selectedApiRoute)">
                    {{ t('plugin.devtools.commands.fillExample') }}
                  </v-btn>
                </div>
                <div v-if="apiRouteParams.length" class="plugin-devtools__params-grid">
                  <v-text-field
                    v-for="param in apiRouteParams"
                    :key="param.name"
                    v-model="apiPathParams[param.name]"
                    density="compact"
                    variant="outlined"
                    :label="t('plugin.devtools.fields.pathParam', { name: param.name })"
                    hide-details
                  />
                </div>
                <div class="plugin-devtools__resolved-route">
                  <span>{{ t('plugin.devtools.fields.resolvedRoute') }}</span>
                  <code>{{ resolvedApiRoutePath }}</code>
                </div>
                <p class="plugin-devtools__hint">{{ t('plugin.devtools.descriptions.routeTemplate') }}</p>
                <details class="plugin-devtools__details">
                  <summary>{{ t('plugin.devtools.fields.advancedRouteTemplate') }}</summary>
                  <v-text-field v-model="apiRoutePath" density="compact" variant="outlined" :label="t('plugin.devtools.fields.routeTemplate')" hide-details />
                </details>
                <div v-if="selectedApiRequestFields.length || selectedApiQueryFields.length" class="plugin-devtools__schema-grid">
                  <section class="plugin-devtools__schema-panel">
                    <h4>{{ t('plugin.devtools.fields.requestSchema') }}</h4>
                    <div v-if="selectedApiRequestFields.length" class="plugin-devtools__schema-form">
                      <div v-for="field in selectedApiRequestFields" :key="field.name" class="plugin-devtools__schema-field">
                        <div class="plugin-devtools__schema-label">
                          <strong>{{ field.name }}</strong>
                          <span>{{ schemaFieldKind(field) }} · {{ field.required ? t('plugin.devtools.values.requiredField') : t('plugin.devtools.values.optionalField') }}</span>
                        </div>
                        <v-switch
                          v-if="isBooleanField(field)"
                          :model-value="Boolean(apiPayloadFieldValues[field.name])"
                          density="compact"
                          color="primary"
                          hide-details
                          @update:model-value="(value) => setApiSchemaField('payload', field, value)"
                        />
                        <v-select
                          v-else-if="field.enumValues.length"
                          :model-value="String(apiPayloadFieldValues[field.name] ?? '')"
                          :items="field.enumValues"
                          density="compact"
                          variant="outlined"
                          hide-details
                          @update:model-value="(value) => setApiSchemaField('payload', field, value)"
                        />
                        <CodeEditor
                          v-else-if="isJsonField(field)"
                          :model-value="formatSchemaInputValue(apiPayloadFieldValues[field.name])"
                          language="json"
                          schema-id="plugin-devtools-payload"
                          :height="120"
                          hide-label
                          @update:model-value="(value) => setApiSchemaField('payload', field, value)"
                        />
                        <v-text-field
                          v-else
                          :model-value="formatSchemaInputValue(apiPayloadFieldValues[field.name])"
                          :type="isNumberField(field) ? 'number' : 'text'"
                          density="compact"
                          variant="outlined"
                          hide-details
                          @update:model-value="(value) => setApiSchemaField('payload', field, value)"
                        />
                        <p v-if="field.description" class="plugin-devtools__hint">{{ field.description }}</p>
                      </div>
                    </div>
                    <p v-else class="plugin-devtools__hint">{{ t('plugin.devtools.values.noSchemaFields') }}</p>
                  </section>
                  <section class="plugin-devtools__schema-panel">
                    <h4>{{ t('plugin.devtools.fields.querySchema') }}</h4>
                    <div v-if="selectedApiQueryFields.length" class="plugin-devtools__schema-form">
                      <div v-for="field in selectedApiQueryFields" :key="field.name" class="plugin-devtools__schema-field">
                        <div class="plugin-devtools__schema-label">
                          <strong>{{ field.name }}</strong>
                          <span>{{ schemaFieldKind(field) }} · {{ field.required ? t('plugin.devtools.values.requiredField') : t('plugin.devtools.values.optionalField') }}</span>
                        </div>
                        <v-switch
                          v-if="isBooleanField(field)"
                          :model-value="Boolean(apiQueryFieldValues[field.name])"
                          density="compact"
                          color="primary"
                          hide-details
                          @update:model-value="(value) => setApiSchemaField('query', field, value)"
                        />
                        <v-select
                          v-else-if="field.enumValues.length"
                          :model-value="String(apiQueryFieldValues[field.name] ?? '')"
                          :items="field.enumValues"
                          density="compact"
                          variant="outlined"
                          hide-details
                          @update:model-value="(value) => setApiSchemaField('query', field, value)"
                        />
                        <CodeEditor
                          v-else-if="isJsonField(field)"
                          :model-value="formatSchemaInputValue(apiQueryFieldValues[field.name])"
                          language="json"
                          schema-id="plugin-devtools-payload"
                          :height="120"
                          hide-label
                          @update:model-value="(value) => setApiSchemaField('query', field, value)"
                        />
                        <v-text-field
                          v-else
                          :model-value="formatSchemaInputValue(apiQueryFieldValues[field.name])"
                          :type="isNumberField(field) ? 'number' : 'text'"
                          density="compact"
                          variant="outlined"
                          hide-details
                          @update:model-value="(value) => setApiSchemaField('query', field, value)"
                        />
                        <p v-if="field.description" class="plugin-devtools__hint">{{ field.description }}</p>
                      </div>
                    </div>
                    <p v-else class="plugin-devtools__hint">{{ t('plugin.devtools.values.noSchemaFields') }}</p>
                  </section>
                </div>
                <details class="plugin-devtools__details">
                  <summary>{{ t('plugin.devtools.values.requestJsonPreview') }}</summary>
                  <div class="plugin-devtools__two-col">
                    <CodeEditor v-model="apiPayloadText" language="json" schema-id="plugin-devtools-payload" :label="t('plugin.devtools.fields.payloadJson')" :height="150" />
                    <CodeEditor v-model="apiQueryText" language="json" schema-id="plugin-devtools-payload" :label="t('plugin.devtools.fields.queryJson')" :height="150" />
                  </div>
                </details>
                <v-btn variant="tonal" prepend-icon="mdi-api" :loading="!!actionLoading['api-probe']" @click="runApiProbe">{{ t('plugin.devtools.commands.runApiProbe') }}</v-btn>
              </section>

              <section class="plugin-devtools__block">
                <h3>{{ t('plugin.devtools.sections.streamStorage') }}</h3>
                <div class="plugin-devtools__storage-grid">
                  <v-text-field v-model="streamId" density="compact" variant="outlined" :label="t('plugin.devtools.fields.streamId')" hide-details />
                  <v-btn variant="tonal" prepend-icon="mdi-broadcast" :loading="!!actionLoading['stream-probe']" @click="runStreamProbe">{{ t('plugin.devtools.commands.streamProbe') }}</v-btn>
                  <v-text-field v-model="storagePrefix" density="compact" variant="outlined" :label="t('plugin.devtools.fields.storagePrefix')" hide-details />
                  <v-btn variant="tonal" prepend-icon="mdi-database-search" :loading="!!actionLoading['storage-probe']" @click="runStorageProbe">{{ t('plugin.devtools.commands.storageProbe') }}</v-btn>
                </div>
              </section>
            </section>

          </div>
        </section>

        <section class="sm-panel plugin-devtools__result">
          <div class="sm-panel__header">
            <h2 class="sm-panel__title">{{ resultDisplayTitle }}</h2>
            <v-chip v-if="traceEvents.length" color="primary" size="small" variant="tonal">{{ t('plugin.devtools.values.eventCount', { count: traceEvents.length }) }}</v-chip>
          </div>
          <div class="plugin-devtools__result-body">
            <p v-if="!resultPayload" class="plugin-devtools__hint">{{ t('plugin.devtools.values.noResultYet') }}</p>
            <template v-else>
              <div v-if="resultFacts.length" class="plugin-devtools__summary">
                <v-chip v-for="item in resultFacts" :key="item.label" size="small" variant="tonal">
                  {{ item.label }}: {{ item.value }}
                </v-chip>
              </div>
              <div v-if="resultIssues.length" class="plugin-devtools__surface-list">
                <div v-for="(issue, index) in resultIssues" :key="`${issue.code || 'issue'}-${index}`" class="plugin-devtools__surface-item">
                  <strong>{{ issue.code || issue.severity || t('plugin.devtools.values.issue') }}</strong>
                  <span>{{ issue.message || issue.detail || issue }}</span>
                </div>
              </div>
              <div v-if="resultActionItems.length" class="plugin-devtools__issue-list">
                <div v-for="item in resultActionItems" :key="item.title" class="plugin-devtools__issue-item">
                  <v-icon size="16">{{ item.icon }}</v-icon>
                  <strong>{{ item.title }}</strong>
                  <span>{{ item.detail }}</span>
                </div>
              </div>
              <div v-if="resultKeyValues.length" class="plugin-devtools__surface-list">
                <div v-for="item in resultKeyValues" :key="item.label" class="plugin-devtools__surface-item">
                  <strong>{{ item.label }}</strong>
                  <span>{{ item.value }}</span>
                </div>
              </div>
              <p
                v-if="!resultFacts.length && !resultIssues.length && !resultActionItems.length && !resultKeyValues.length"
                class="plugin-devtools__hint"
              >
                {{ t('plugin.devtools.values.noStructuredResult') }}
              </p>
            </template>
          </div>
        </section>
      </main>
    </div>
  </section>
</template>

<style scoped>
.plugin-devtools {
  min-height: calc(100vh - 64px - 48px);
  max-width: 100%;
  overflow-x: clip;
}

.plugin-devtools__header-actions,
.plugin-devtools__command-row,
.plugin-devtools__summary,
.plugin-devtools__probe-grid {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex-wrap: wrap;
}

.plugin-devtools__command-row > :deep(.v-input) {
  flex: 1 1 220px;
  min-width: 180px;
}

.plugin-devtools__command-row :deep(.v-switch) {
  flex: 0 0 auto;
  min-width: 0;
}

.plugin-devtools__command-row :deep(.v-btn),
.plugin-devtools__probe-grid :deep(.v-btn),
.plugin-devtools__storage-grid :deep(.v-btn) {
  min-height: 40px;
}

.plugin-devtools__grid {
  display: grid;
  grid-template-columns: minmax(260px, 320px) minmax(0, 1fr);
  align-items: start;
  gap: 16px;
  min-width: 0;
  min-height: 0;
}

.plugin-devtools__plugins,
.plugin-devtools__workspace,
.plugin-devtools__workspace-top,
.plugin-devtools__window,
.plugin-devtools__window-item,
.plugin-devtools__result {
  min-width: 0;
  max-width: 100%;
}

.plugin-devtools__plugins {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  position: sticky;
  top: 80px;
  height: calc(100dvh - 104px);
  max-height: none;
  overflow: hidden;
}

.plugin-devtools :deep(.sm-panel__header) {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 18px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.plugin-devtools :deep(.sm-panel__title) {
  margin: 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 0;
  line-height: 1.25;
}

.plugin-devtools :deep(.sm-panel__subtitle) {
  margin: 4px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 13px;
  line-height: 1.35;
}

.plugin-devtools :deep(.sm-panel__body) {
  padding: 14px 18px 18px;
}

.plugin-devtools__plugins :deep(.sm-panel__body) {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-height: 0;
  overflow: hidden;
}

.plugin-devtools__plugin-list {
  margin-top: 12px;
  min-height: 0;
  overflow: auto;
}

.plugin-devtools__main {
  display: grid;
  grid-template-rows: auto auto;
  align-content: start;
  gap: 16px;
  min-width: 0;
}

.plugin-devtools__workspace-header {
  align-items: flex-start;
}

.plugin-devtools__workspace-header :deep(.v-btn) {
  flex: 0 0 auto;
  margin-top: 2px;
}

.plugin-devtools__workspace-top {
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.plugin-devtools__tabs {
  min-height: 44px;
  padding: 0 18px;
  background: transparent;
  box-shadow: none;
}

.plugin-devtools__tabs :deep(.v-slide-group__container),
.plugin-devtools__tabs :deep(.v-slide-group__content) {
  min-height: 44px;
}

.plugin-devtools__tabs :deep(.v-slide-group__content) {
  align-items: center;
  gap: 6px;
}

.plugin-devtools__tabs :deep(.v-tab) {
  height: 44px;
  min-height: 44px;
  min-width: 0;
  padding: 0 14px;
  text-transform: none;
  letter-spacing: 0;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  border-radius: 0;
  color: rgba(var(--v-theme-on-surface), 0.66);
}

.plugin-devtools__tabs :deep(.v-tab--selected) {
  color: rgb(var(--v-theme-primary));
  background: transparent;
}

.plugin-devtools__tabs :deep(.v-tab__slider) {
  height: 2px;
  border-radius: 999px 999px 0 0;
}

.plugin-devtools__window {
  padding: 14px 16px 16px;
}

.plugin-devtools__two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 14px;
}

.plugin-devtools__block {
  display: grid;
  gap: 12px;
  align-content: start;
  min-width: 0;
}

.plugin-devtools__block h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}

.plugin-devtools__hint {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 13px;
  line-height: 1.45;
}

.plugin-devtools__hint--warning {
  color: rgb(var(--v-theme-warning));
}

.plugin-devtools__hint-panel {
  display: grid;
  gap: 4px;
  padding: 0 0 12px;
  margin-bottom: 14px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.plugin-devtools__hint-panel h3,
.plugin-devtools__hint-panel p {
  margin: 0;
}

.plugin-devtools__hint-panel h3 {
  font-size: 15px;
  font-weight: 800;
}

.plugin-devtools__hint-panel p {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 13px;
  line-height: 1.45;
}

.plugin-devtools__params-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.plugin-devtools__resolved-route {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 8px 10px;
  border-radius: 8px;
  color: rgba(var(--v-theme-on-surface), 0.72);
  background: rgba(var(--v-theme-surface-variant), 0.42);
  font-size: 13px;
}

.plugin-devtools__resolved-route code {
  min-width: 0;
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}

.plugin-devtools__chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.plugin-devtools__chip-list--compact {
  gap: 4px;
}

.plugin-devtools__metadata-strip,
.plugin-devtools__section-head,
.plugin-devtools__pager {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}

.plugin-devtools__metadata-strip {
  margin-top: 12px;
}

.plugin-devtools__section-head {
  justify-content: space-between;
}

.plugin-devtools__section-head h3 {
  margin: 0;
}

.plugin-devtools__pager {
  color: rgba(var(--v-theme-on-surface), 0.66);
  font-size: 13px;
}

.plugin-devtools__empty-inline {
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 13px;
  line-height: 24px;
}

.plugin-devtools__surface-grid {
  column-count: 2;
  column-gap: 14px;
}

.plugin-devtools__surface {
  display: inline-grid;
  gap: 10px;
  width: 100%;
  min-width: 0;
  margin: 0 0 14px;
  padding: 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.22);
  break-inside: avoid;
}

.plugin-devtools__surface-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.plugin-devtools__surface-head h3 {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  font-size: 14px;
  font-weight: 800;
}

.plugin-devtools__surface-list {
  display: grid;
  gap: 8px;
}

.plugin-devtools__issue-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.plugin-devtools__issue-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 6px 9px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.4);
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 12px;
  line-height: 1.35;
}

.plugin-devtools__issue-item strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 800;
  white-space: nowrap;
}

.plugin-devtools__issue-item span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.plugin-devtools__capability-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.plugin-devtools__capability-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.32);
}

.plugin-devtools__capability-item span {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plugin-devtools__capability-item strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 16px;
  font-weight: 800;
  line-height: 1.2;
}

.plugin-devtools__capability-item :deep(.v-chip) {
  justify-self: start;
}

.plugin-devtools__trace-events {
  margin-top: 12px;
}

.plugin-devtools__surface-item {
  display: grid;
  gap: 3px;
  min-width: 0;
  padding: 8px 2px;
  border-bottom: 1px solid rgba(var(--v-border-color), calc(var(--v-border-opacity) * 0.65));
}

.plugin-devtools__surface-item:last-child {
  border-bottom: 0;
  padding-bottom: 2px;
}

.plugin-devtools__surface-item--with-icon {
  grid-template-columns: 22px minmax(0, 1fr);
  align-items: start;
}

.plugin-devtools__action-list {
  margin-top: 12px;
}

.plugin-devtools__surface-item strong,
.plugin-devtools__surface-item span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.plugin-devtools__surface-item strong {
  font-size: 13px;
  font-weight: 800;
}

.plugin-devtools__surface-item span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  line-height: 1.45;
}

.plugin-devtools__mini-pre {
  max-height: 240px;
  margin: 0;
  padding: 12px;
  overflow: auto;
  border-radius: 8px;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-surface-variant), 0.42);
  font-size: 12px;
  line-height: 1.5;
}

.plugin-devtools__data-block {
  margin-top: 14px;
  min-width: 0;
}

.plugin-devtools__table-scroll {
  width: 100%;
  min-width: 0;
}

.plugin-devtools__trace-table {
  margin-top: 12px;
}

.plugin-devtools__table-scroll :deep(.v-table) {
  width: 100%;
  min-width: 0;
}

.plugin-devtools__table-scroll :deep(.v-table__wrapper) {
  overflow-x: auto;
}

.plugin-devtools__data-block .plugin-devtools__table-scroll :deep(.v-table__wrapper > table),
.plugin-devtools__trace-table :deep(.v-table__wrapper > table) {
  width: 100%;
  min-width: 640px;
}

.plugin-devtools__data-block :deep(.v-pagination) {
  justify-content: flex-end;
  margin-top: 8px;
}

.plugin-devtools__page-size {
  width: 132px;
  flex: 0 0 132px;
}

.plugin-devtools__probe-grid {
  display: grid;
  grid-template-columns: minmax(120px, 180px) auto max-content;
  align-items: center;
}

.plugin-devtools__schema-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.plugin-devtools__schema-panel {
  display: grid;
  gap: 12px;
  align-content: start;
  min-width: 0;
  padding: 12px 14px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.2);
}

.plugin-devtools__schema-panel h4 {
  margin: 0;
  font-size: 13px;
  font-weight: 800;
}

.plugin-devtools__schema-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.plugin-devtools__schema-list span {
  padding: 3px 7px;
  border-radius: 6px;
  color: rgba(var(--v-theme-on-surface), 0.74);
  background: rgb(var(--v-theme-surface));
  font-size: 12px;
  line-height: 1.35;
}

.plugin-devtools__schema-form {
  display: grid;
  gap: 10px;
}

.plugin-devtools__schema-field {
  display: grid;
  gap: 6px;
  min-width: 0;
  padding: 0;
}

.plugin-devtools__schema-label {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 12px;
  line-height: 1.35;
}

.plugin-devtools__schema-label strong {
  min-width: 0;
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
}

.plugin-devtools__schema-label span {
  flex: 0 0 auto;
}

.plugin-devtools__details {
  display: grid;
  gap: 10px;
}

.plugin-devtools__details summary {
  cursor: pointer;
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 13px;
  font-weight: 700;
}

.plugin-devtools__storage-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  gap: 10px;
  align-items: center;
}

.plugin-devtools__storage-grid :deep(.v-btn) {
  min-width: 142px;
}

.plugin-devtools__result-body {
  display: grid;
  gap: 12px;
  min-width: 0;
  padding: 16px;
}

.plugin-devtools__result pre,
.plugin-devtools__result-body pre {
  margin: 0;
  padding: 16px;
  min-height: 0;
  max-height: 360px;
  overflow: auto;
  font-size: 12px;
  line-height: 1.55;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-surface-variant), 0.42);
}

@media (min-width: 961px) {
  .plugin-devtools__workspace {
    overflow-x: clip;
    overflow-y: visible;
  }

  .plugin-devtools__workspace-top {
    position: sticky;
    top: 80px;
    z-index: 3;
    background: rgb(var(--v-theme-surface));
    border-radius: var(--sm-radius) var(--sm-radius) 0 0;
  }
}

@media (max-width: 960px) {
  .plugin-devtools__grid,
  .plugin-devtools__two-col {
    grid-template-columns: minmax(0, 1fr);
  }

  .plugin-devtools__plugins {
    position: static;
    top: auto;
    height: auto;
    max-height: 280px;
  }

  .plugin-devtools__plugin-list {
    max-height: 196px;
  }

  .plugin-devtools__surface-grid {
    column-count: 1;
  }

  .plugin-devtools__probe-grid,
  .plugin-devtools__storage-grid,
  .plugin-devtools__schema-grid,
  .plugin-devtools__params-grid,
  .plugin-devtools__capability-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 760px) {
  .plugin-devtools {
    width: 100%;
    overflow-x: clip;
  }

  .plugin-devtools :deep(.sm-page__header) {
    align-items: stretch;
  }

  .plugin-devtools :deep(.sm-page__title) {
    width: 100%;
    align-items: flex-start;
  }

  .plugin-devtools :deep(.sm-page__copy) {
    min-width: 0;
  }

  .plugin-devtools :deep(.sm-page__heading) {
    max-width: 100%;
    white-space: normal;
    word-break: keep-all;
    overflow-wrap: break-word;
  }

  .plugin-devtools__header-actions {
    width: 100%;
    align-items: stretch;
  }

  .plugin-devtools__header-actions :deep(.v-btn) {
    flex: 1 1 142px;
    min-width: 0;
  }

  .plugin-devtools__grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  .plugin-devtools__plugin-list {
    max-height: 180px;
  }

  .plugin-devtools__plugins {
    position: static;
    top: auto;
    height: auto;
    max-height: 264px;
  }

  .plugin-devtools__main {
    grid-template-rows: auto auto;
  }

  .plugin-devtools__workspace-header {
    align-items: flex-start;
  }

  .plugin-devtools__tabs {
    padding: 0 8px;
    overflow-x: auto;
  }

  .plugin-devtools__window {
    padding: 12px;
  }

  .plugin-devtools__command-row,
  .plugin-devtools__summary {
    align-items: stretch;
  }

  .plugin-devtools__command-row > :deep(.v-input) {
    flex: 1 1 100%;
    min-width: 0;
  }

  .plugin-devtools__command-row > *,
  .plugin-devtools__summary > * {
    min-width: 0;
  }

  .plugin-devtools__result pre {
    max-height: 420px;
  }
}

@media (min-width: 961px) and (max-width: 1360px) {
  .plugin-devtools__grid {
    grid-template-columns: minmax(220px, 250px) minmax(0, 1fr);
  }

  .plugin-devtools__surface-grid {
    column-count: 1;
  }

  .plugin-devtools__params-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
