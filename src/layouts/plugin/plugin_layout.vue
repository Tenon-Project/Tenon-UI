<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import {
  getPluginsApi, installPluginApi, uploadPluginApi, installGitPluginApi,
  enablePluginApi, disablePluginApi, reloadPluginApi, unloadPluginApi, deletePluginApi, acceptPluginAgreementsApi,
  checkPluginGitUpdateApi, upgradeGitPluginApi, getPluginDetailApi, getPluginConfigApi,
  updatePluginConfigApi, getPluginComponentsApi, purgePluginDataApi, getPluginPurgeProgressApi
} from "@/shared/api/plugins"
import type { PluginDeleteCleanupOptions } from "@/shared/api/plugins"
import { awaitPluginGitTask } from "@/shared/api/pluginGitTask"
import message from "@/scripts/utils/message"
import { showRequestError } from "@/scripts/utils/apiError"
import { resolveI18nText } from "@/scripts/utils/apiMessage"
import dialogs from "@/scripts/utils/dialogs"
import SandboxConfirmDialog from "@/components/dialogs/plugin/SandboxConfirmDialog.vue"
import CodeEditor from "@/components/editor/CodeEditor.vue"
import type { EditorLanguage } from "@/shared/editor/types"
import PermissionApproveDialog from "@/components/dialogs/plugin/PermissionApproveDialog.vue"
import PackageManageDialog from "@/components/dialogs/plugin/PackageManageDialog.vue"
import PluginLogsDialog from "@/components/dialogs/plugin/PluginLogsDialog.vue"
import PluginLifecycleDialog from "@/components/dialogs/plugin/PluginLifecycleDialog.vue"
import bus from 'vue3-eventbus'
import bus_constant from "@/scripts/constant/bus_constant"
import { loadPluginVueComponent, unloadPluginFrontend } from "@/scripts/plugins/runtimeLoader"
import { markRaw } from 'vue'
import { apiPluginsPath } from "@/shared/api/paths"
import { hasPermission } from "@/shared/session/user"
import { displayBrowserDateTime } from "@/shared/time/datetime"
import PluginIcon from "@/components/common/PluginIcon.vue"
import AppSkeleton from "@/components/common/AppSkeleton.vue"
import AppEmptyState from "@/components/common/AppEmptyState.vue"
import { safeHttpUrl } from '@/shared/utils/safeNavigation'
import { getPluginActionContinuation } from "@/shared/api/pluginActionResponse"
import {
  getAutoEnableDependencies,
  getHardBlockingDependencies,
} from "@/shared/api/pluginLifecycle"
import type {
  PluginInfo, PluginAgreement, PluginDependency, PluginComponent,
  PluginGitUpdateInfo, PermissionDetail
} from '@/types/api'
import type { PluginLifecycleDependency, PluginPurgeProgress } from '@/types/plugin'


type PluginConfigEntryState = {
  entry?: string
  entry_file?: string
  icon?: string
  title?: string
  props?: Record<string, unknown>
} | null

type RequiredPluginDeleteCleanupOptions = Required<PluginDeleteCleanupOptions>
type DeleteCleanupOptionKey = keyof RequiredPluginDeleteCleanupOptions

type PluginConfigFieldMeta = {
  key: string
  value?: unknown
  default_value?: unknown
  data_type?: string
  ui?: {
    label?: string
    hint?: string
    component?: string
    component_props?: Record<string, unknown>
    options?: Array<{ label?: string; title?: string; value?: unknown } | string | number | boolean>
    readonly?: boolean
    order?: number
  }
}

const STATUS_MAP: Record<string, { color: string; labelKey: string; icon: string }> = {
  enabled: { color: 'success', labelKey: 'plugin.status.enabled', icon: 'mdi-check-circle' },
  disabled: { color: 'grey', labelKey: 'plugin.status.disabled', icon: 'mdi-pause-circle' },
  error: { color: 'error', labelKey: 'plugin.status.error', icon: 'mdi-alert-circle' },
  unknown: { color: 'warning', labelKey: 'plugin.status.unknown', icon: 'mdi-help-circle' },
  uninstalling: { color: 'warning', labelKey: 'plugin.status.uninstalling', icon: 'mdi-progress-clock' },
}

/** 内置插件数据清理进度的轮询间隔：清理是短生命周期后台任务，2s 足够跟随 4 步进度。 */
const PURGE_POLL_INTERVAL_MS = 2000
/** 进度查询连续失败上限：超过后停止轮询并提示，避免任务丢失后无限空转。 */
const PURGE_POLL_MAX_FAILURES = 3

/** purge current_step 值到 i18n 步骤文案键的显式映射（冻结注册表查找）。 */
const PURGE_STEP_LABEL_KEYS: Record<string, string> = {
  registered_data: 'plugin.purgeDialog.steps.registeredData',
  object_storage: 'plugin.purgeDialog.steps.objectStorage',
  local_data: 'plugin.purgeDialog.steps.localData',
  venv: 'plugin.purgeDialog.steps.venv',
}

const { t } = useI18n()
const router = useRouter()
const canViewGateway = computed(() => hasPermission('plugin.gateway.view'))

const search = ref<string>('')
const plugins = ref<PluginInfo[]>([])
const loading = ref<boolean>(false)
const selectedPlugin = ref<PluginInfo | null>(null)
const detailDialog = ref<boolean>(false)
const sandboxDialog = ref<boolean>(false)
const sandboxPendingAction = ref<string | null>(null)
const sandboxPendingPluginId = ref<string | null>(null)
const sandboxPendingEnableDependencies = ref<boolean>(false)
const agreementDialog = ref<boolean>(false)
const agreementPendingAction = ref<string | null>(null)
const agreementPendingPluginId = ref<string | null>(null)
const agreementPendingRetryPluginId = ref<string | null>(null)
const agreementPendingEnableDependencies = ref<boolean>(false)
const agreementConfirmedSandbox = ref<boolean>(false)
const agreementPluginName = ref<string>('')
const pendingAgreements = ref<PluginAgreement[]>([])
const pendingUsageGuide = ref<Record<string, string> | string | null>(null)
const acceptedAgreementIds = ref<string[]>([])
const agreementError = ref<string>('')
const agreementLoading = ref<boolean>(false)
const permissionDialog = ref<boolean>(false)
const permissionPluginId = ref<string | undefined>(undefined)
const permissionPluginName = ref<string | undefined>(undefined)
const permissionMode = ref<string>('manual')
const pendingPermissionDetails = ref<PermissionDetail[]>([])
const pendingPermissionApprovals = ref<PermissionDetail[]>([])
const permissionPendingAction = ref<string | null>(null)
const permissionPendingPluginId = ref<string | null>(null)
const permissionConfirmedSandbox = ref<boolean>(false)
const permissionPendingEnableDependencies = ref<boolean>(false)
const permissionApprovedForPendingAction = ref<string[]>([])
const packageDialog = ref<boolean>(false)
const packagePluginId = ref<string | undefined>(undefined)
const packagePluginName = ref<string | undefined>(undefined)
const logsDialog = ref<boolean>(false)
const logsPluginId = ref<string | undefined>(undefined)
const logsPluginName = ref<string | undefined>(undefined)
let configRequestVersion = 0
let detailRequestVersion = 0
const configDialog = ref<boolean>(false)
const configLoading = ref<boolean>(false)
const configSaving = ref<boolean>(false)
const configPluginId = ref<string | null>(null)
const configPluginName = ref<string | null>(null)
const configEntry = ref<PluginConfigEntryState>(null)
const configComponent = ref<ReturnType<typeof markRaw> | null>(null)
const configError = ref<string>('')
const configSchema = ref<Record<string, PluginConfigFieldMeta>>({})
const configValues = ref<Record<string, unknown>>({})
const initialConfigValues = ref<Record<string, unknown>>({})
const detailErrorExpanded = ref<boolean>(false)
const uploadDialog = ref<boolean>(false)
const uploadFile = ref<File | null>(null)
const uploadFileErrors = ref<string[]>([])
const uploadLoading = ref<boolean>(false)
const gitDialog = ref<boolean>(false)
const gitUrl = ref<string>('')
const gitBranch = ref<string>('')
const gitUrlErrors = ref<string[]>([])
const gitLoading = ref<boolean>(false)
const gitUpdateLoading = ref<Record<string, boolean>>({})
const gitUpdateInfo = ref<Record<string, PluginGitUpdateInfo | null>>({})
const lifecycleDialog = ref<boolean>(false)
const lifecyclePendingAction = ref<'enable' | 'disable' | null>(null)
const lifecyclePendingPlugin = ref<PluginInfo | null>(null)
const lifecycleActionLoading = ref<Record<string, boolean>>({})
const deleteDialog = ref<boolean>(false)
const deletePendingPlugin = ref<PluginInfo | null>(null)
const deleteLoading = ref<boolean>(false)
const deleteCleanupOptions = ref<RequiredPluginDeleteCleanupOptions>({
  registered_data: false,
  object_storage: false,
  local_data: false,
})
/** 内置插件「清除数据」对话框阶段：confirm 为勾选确认，progress 为后台清理进度。 */
type PurgePhase = 'confirm' | 'progress'
const purgeDialog = ref<boolean>(false)
const purgePhase = ref<PurgePhase>('confirm')
const purgePendingPlugin = ref<PluginInfo | null>(null)
const purgeLoading = ref<boolean>(false)
const purgeProgress = ref<PluginPurgeProgress | null>(null)
const purgeCleanupOptions = ref<RequiredPluginDeleteCleanupOptions>({
  registered_data: false,
  object_storage: false,
  local_data: false,
})
/** 已提交清理、尚未到达终态的插件 ID：跨对话框关闭保持「清理中」判定与入口禁用。 */
const purgeRunningPluginId = ref<string | null>(null)
let purgePollTimer: ReturnType<typeof setInterval> | null = null
let purgePollFailures = 0
let autoCheckTimer: ReturnType<typeof setTimeout> | null = null

const filteredPlugins = computed(() => {
  if (!search.value) return plugins.value
  const s = search.value.toLowerCase()
  return plugins.value.filter(p =>
    (p.id || '').toLowerCase().includes(s) || (p.name || '').toLowerCase().includes(s) ||
    (p.description || '').toLowerCase().includes(s) || (p.author || '').toLowerCase().includes(s)
  )
})

/** 插件分组展示键：与后端 manifest group 值域对应，custom 为外置插件兜底分组。 */
type PluginGroupKey = 'auth' | 'message' | 'training' | 'ops' | 'ups' | 'devtools' | 'custom'
const PLUGIN_GROUP_ORDER: readonly PluginGroupKey[] = ['auth', 'message', 'training', 'ops', 'ups', 'devtools', 'custom']

/** 按分组聚合插件列表：已知分组保持固定顺序，未知或未声明分组的插件归入 custom 兜底。 */
const groupedPlugins = computed(() => {
  const buckets = new Map<PluginGroupKey, PluginInfo[]>()
  for (const plugin of filteredPlugins.value) {
    const declared = plugin.group as PluginGroupKey | undefined
    const key: PluginGroupKey =
      declared && PLUGIN_GROUP_ORDER.includes(declared) ? declared : 'custom'
    const bucket = buckets.get(key)
    if (bucket) bucket.push(plugin)
    else buckets.set(key, [plugin])
  }
  return PLUGIN_GROUP_ORDER
    .filter((key) => (buckets.get(key) || []).length > 0)
    .map((key) => ({ key, plugins: buckets.get(key) || [] }))
})

const collapsedGroups = ref<Record<string, boolean>>({})

function groupCollapsed(key: string): boolean {
  return collapsedGroups.value[key] === true
}

function toggleGroup(key: string): void {
  collapsedGroups.value = { ...collapsedGroups.value, [key]: !collapsedGroups.value[key] }
}

const genericConfigFields = computed<PluginConfigFieldMeta[]>(() => {
  return Object.entries(configSchema.value || {})
    .map(([key, meta]) => ({ ...(meta || {}), key }))
    .sort((a, b) => Number(a.ui?.order ?? 0) - Number(b.ui?.order ?? 0) || a.key.localeCompare(b.key))
})

const deleteCleanupItems = computed<Array<{ key: DeleteCleanupOptionKey; icon: string; title: string; description: string }>>(() => [
  {
    key: 'registered_data',
    icon: 'mdi-database-remove-outline',
    title: t('plugin.deleteDialog.options.registeredData.title'),
    description: t('plugin.deleteDialog.options.registeredData.description'),
  },
  {
    key: 'object_storage',
    icon: 'mdi-cloud-remove-outline',
    title: t('plugin.deleteDialog.options.objectStorage.title'),
    description: t('plugin.deleteDialog.options.objectStorage.description'),
  },
  {
    key: 'local_data',
    icon: 'mdi-folder-remove-outline',
    title: t('plugin.deleteDialog.options.localData.title'),
    description: t('plugin.deleteDialog.options.localData.description'),
  },
])

function getStatusInfo(status: string) { return STATUS_MAP[status] || STATUS_MAP.unknown }
function isPluginEnabled(plugin: PluginInfo) { return (plugin?.desired_status || plugin?.status) === 'enabled' }
function pluginDependencies(plugin: PluginInfo): PluginDependency[] { return plugin?.lifecycle?.dependencies || [] }
function enabledDependents(plugin: PluginInfo): PluginDependency[] { return (plugin?.lifecycle?.enabled_dependents || []) as PluginDependency[] }
function blockingDependencies(plugin: PluginInfo): PluginDependency[] { return pluginDependencies(plugin).filter(item => item.blocking) }
function hardBlockingDependencies(plugin: PluginInfo): PluginLifecycleDependency[] { return getHardBlockingDependencies(pluginDependencies(plugin)) }
function autoEnableDependencies(plugin: PluginInfo): PluginLifecycleDependency[] { return getAutoEnableDependencies(pluginDependencies(plugin)) }
function hasLifecycleWarning(plugin: PluginInfo) { return blockingDependencies(plugin).length > 0 || enabledDependents(plugin).length > 0 }
function dependencyStatusKey(dependency: PluginDependency): string {
  if (!dependency.installed) return 'plugin.lifecycle.dependencyMissing'
  if (!dependency.version_satisfied) return 'plugin.lifecycle.dependencyVersionMismatch'
  if (!dependency.enabled) return 'plugin.lifecycle.dependencyDisabled'
  return 'plugin.lifecycle.dependencyReady'
}
function pluginStatusDescription(plugin: PluginInfo): string {
  if (plugin?.status === 'error') return pluginErrorSummary(plugin)
  if (blockingDependencies(plugin).length) return t('plugin.lifecycle.blockedDependenciesCount', { count: blockingDependencies(plugin).length })
  if (enabledDependents(plugin).length) return t('plugin.lifecycle.enabledDependentsCount', { count: enabledDependents(plugin).length })
  return isPluginEnabled(plugin) ? t('plugin.lifecycle.enabledSummary') : t('plugin.lifecycle.disabledSummary')
}

async function loadPlugins() {
  loading.value = true
  try {
    const res = await getPluginsApi()
    plugins.value = Array.isArray(res.data) ? res.data : []
    if (selectedPlugin.value) {
      const selectedPluginId = selectedPlugin.value.id
      const current = plugins.value.find(plugin => plugin.id === selectedPluginId)
      if (current) selectedPlugin.value = { ...selectedPlugin.value, ...current }
    }
    scheduleGitUpdateChecks()
  }
  catch (e) { showRequestError(message, null, e, t('plugin.messages.loadListFailed')) }
  finally { loading.value = false }
}

function unwrapArrayResponse<T>(res: unknown): T[] {
  const r = res as Record<string, unknown> | null | undefined
  if (Array.isArray(r?.data)) return r.data as T[]
  return []
}

interface PluginActionResponse {
  status?: number
  code?: string
  message?: string
  data?: {
    task_id?: string
    kind?: string
    status?: string
    plugin_id?: string
    manifest?: { id?: string; name?: string; version?: string; [key: string]: unknown }
    permission_details?: PermissionDetail[]
    permission_approvals?: PermissionDetail[]
    agreements?: PluginAgreement[]
    usage_guide?: Record<string, string> | string | null
    dependencies?: PluginDependency[]
  }
}

async function finishPluginAction(action: string, res: PluginActionResponse, pluginId: string | null = null) {
  const fallbackKeyMap: Record<string, string> = {
    install: 'api.plugin.installed',
    enable: 'api.plugin.enabled',
    reload: 'api.plugin.reloaded',
    upload: 'api.plugin.uploaded',
    git: 'api.plugin.gitInstalled',
    upgrade: 'api.plugin.gitUpgraded',
  }
  const effectivePluginId = pluginId || res?.data?.plugin_id || res?.data?.manifest?.id || null
  message.showApiSuccess(null, res, fallbackKeyMap[action] || 'api.common.success')
  await loadPlugins()
  if (effectivePluginId && ['enable', 'reload', 'upgrade', 'upload', 'git', 'install'].includes(action)) {
    unloadPluginFrontend(effectivePluginId)
  }
  if (['enable', 'reload', 'upgrade', 'upload', 'git', 'install'].includes(action)) {
    bus.emit(bus_constant.UPDATE_PLUGIN_MENU)
  }
  if (action === 'enable' && effectivePluginId) {
    void showPluginNextStep(effectivePluginId)
  }
}

async function showPluginNextStep(pluginId: string) {
  const plugin = plugins.value.find(item => item.id === pluginId)
  const pluginName = plugin?.name || pluginId
  try {
    const res = await getPluginComponentsApi({ plugin_id: pluginId })
    const page = unwrapArrayResponse<PluginComponent>(res)
      .filter((item) => item.plugin_id === pluginId && item.component_type === 'page')
      .find((item) => item.route_path || item.entry_file)

    if (page) {
      await dialogs.confirm(
        t('plugin.messages.enabledNextTitle'),
        t('plugin.messages.enabledNextPageText', { name: pluginName }),
        t('plugin.actions.openPage'),
        t('common.actions.close'),
      )
      if (page.route_path) {
        await router.push(page.route_path)
      } else {
        await router.push({ name: 'pluginPage', params: { pluginId } })
      }
      return
    }

    let configPlugin = plugin
    if (plugin && !hasConfigEntry(plugin)) {
      try {
        const detail = await getPluginDetailApi(pluginId)
        configPlugin = detail.data
      } catch (e) {
        configPlugin = plugin
      }
    }

    if (configPlugin && hasConfigEntry(configPlugin)) {
      await dialogs.confirm(
        t('plugin.messages.enabledNextTitle'),
        t('plugin.messages.enabledNextConfigText', { name: pluginName }),
        t('plugin.actions.configure'),
        t('common.actions.close'),
      )
      await openConfigDialog(configPlugin)
    }
  } catch (e) {
    if (e !== 'close') {
      console.warn(t('plugin.messages.enabledNextStepFailed'), e)
    }
  }
}

async function handleInstall(pluginId: string) {
  try {
    const res = await installPluginApi(pluginId)
    if (await handleActionResponse(res, 'install', pluginId)) return
    message.showApiSuccess(null, res, 'api.plugin.installed'); loadPlugins()
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.installFailed')) }
}

async function handleUpload() { uploadFile.value = null; uploadFileErrors.value = []; uploadDialog.value = true }

async function submitUpload() {
  uploadFileErrors.value = []
  if (!uploadFile.value) { uploadFileErrors.value = [t('plugin.messages.chooseFile')]; return }
  uploadLoading.value = true
  try {
    const res = await uploadPluginApi(uploadFile.value)
    if (await handleActionResponse(res, 'upload', res.data?.plugin_id || '')) { uploadDialog.value = false; return }
    message.showApiSuccess(null, res, 'api.plugin.uploaded'); uploadDialog.value = false; loadPlugins()
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.uploadFailed')) }
  finally { uploadLoading.value = false }
}

async function handleGitInstall() { gitUrl.value = ''; gitBranch.value = ''; gitUrlErrors.value = []; gitDialog.value = true }

async function submitGitInstall() {
  gitUrlErrors.value = []
  if (!gitUrl.value) { gitUrlErrors.value = [t('plugin.messages.gitUrlRequired')]; return }
  gitLoading.value = true
  try {
    const submitted = await installGitPluginApi(gitUrl.value, gitBranch.value || null)
    const res = await awaitPluginGitTask(submitted.data?.task_id as string)
    if (await handleActionResponse(res, 'git', res.data?.plugin_id || '')) { gitDialog.value = false; return }
    // 终态失败（clone/校验/任务超时）保留对话框与输入，只提示错误，不刷新列表。
    if (res.status !== 1) { message.showApiError(null, res, t('plugin.messages.gitInstallFailed')); return }
    message.showApiSuccess(null, res, 'api.plugin.gitInstalled'); gitDialog.value = false; loadPlugins()
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.gitInstallFailed')) }
  finally { gitLoading.value = false }
}

async function handleActionResponse(
  res: PluginActionResponse | undefined,
  action: string,
  pluginId: string,
  confirmedSandbox = false,
  enableDependencies = false,
): Promise<boolean> {
  if (!res) return false
  const continuation = getPluginActionContinuation(res)
  if (continuation === 'sandbox') {
    sandboxPendingAction.value = action; sandboxPendingPluginId.value = pluginId || res.data?.plugin_id || res.data?.manifest?.id || null
    sandboxPendingEnableDependencies.value = enableDependencies
    sandboxDialog.value = true; return true
  }
  if (continuation === 'permission') {
    const approvalPluginId = res.data?.plugin_id || pluginId
    if (!approvalPluginId) return false
    openPermissionDialog(
      approvalPluginId,
      getPluginName(approvalPluginId),
      'continue',
      res.data?.permission_details || [],
      action,
      confirmedSandbox,
      res.data?.permission_approvals || [],
      pluginId,
      enableDependencies,
    )
    return true
  }
  if (continuation === 'agreement') {
    const approvalPluginId = res.data?.plugin_id || pluginId || res.data?.manifest?.id
    if (!approvalPluginId) return false
    openAgreementDialog(
      approvalPluginId,
      getPluginName(approvalPluginId),
      action,
      res.data?.agreements || [],
      res.data?.usage_guide || null,
      confirmedSandbox,
      pluginId,
      enableDependencies,
    )
    return true
  }
  if (continuation === 'dependency') {
    const pendingPluginId = res.data?.plugin_id || pluginId
    if (!pendingPluginId) return false
    const plugin = plugins.value.find(item => item.id === pendingPluginId) || {
      id: pendingPluginId,
      name: getPluginName(pendingPluginId),
      status: 'disabled',
    }
    lifecyclePendingPlugin.value = {
      ...plugin,
      lifecycle: {
        ...(plugin.lifecycle || {}),
        dependencies: res.data?.dependencies || plugin.lifecycle?.dependencies || [],
      },
    }
    lifecyclePendingAction.value = 'enable'
    lifecycleDialog.value = true
    return true
  }
  return false
}

async function handleEnable(pluginId: string, enableDependencies = false) {
  lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [pluginId]: true }
  try {
    const res = await enablePluginApi(pluginId, false, enableDependencies)
    if (await handleActionResponse(res, 'enable', pluginId, false, enableDependencies)) return
    await finishPluginAction('enable', res, pluginId)
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.enableFailed')) }
  finally { lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [pluginId]: false } }
}

async function performDisable(pluginId: string) {
  lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [pluginId]: true }
  try {
    const res = await disablePluginApi(pluginId)
    message.showApiSuccess(null, res, 'api.plugin.disabled'); unloadPluginFrontend(pluginId); await loadPlugins(); bus.emit(bus_constant.UPDATE_PLUGIN_MENU)
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.disableFailed')) }
  finally { lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [pluginId]: false } }
}

function requestLifecycleChange(plugin: PluginInfo, enable: boolean) {
  if (!plugin || plugin.status === 'uninstalling' || lifecycleActionLoading.value[plugin.id]) return
  if (enable && pluginDependencies(plugin).length === 0 && plugin.status !== 'error') {
    handleEnable(plugin.id)
    return
  }
  lifecyclePendingPlugin.value = plugin
  lifecyclePendingAction.value = enable ? 'enable' : 'disable'
  lifecycleDialog.value = true
}

async function confirmLifecycleChange() {
  const plugin = lifecyclePendingPlugin.value
  const action = lifecyclePendingAction.value
  if (!plugin || !action) return
  lifecycleDialog.value = false
  if (action === 'enable') await handleEnable(plugin.id, autoEnableDependencies(plugin).length > 0)
  else await performDisable(plugin.id)
  lifecyclePendingPlugin.value = null
  lifecyclePendingAction.value = null
}

async function handleReload(pluginId: string) {
  lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [pluginId]: true }
  try {
    const res = await reloadPluginApi(pluginId)
    if (await handleActionResponse(res, 'reload', pluginId)) return
    await finishPluginAction('reload', res, pluginId)
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.reloadFailed')) }
  finally { lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [pluginId]: false } }
}

async function handleUnload(pluginId: string) {
  try {
    await dialogs.confirm(t('plugin.messages.unloadConfirmTitle'), t('plugin.messages.unloadConfirmText'), 'warning')
    lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [pluginId]: true }
    const res = await unloadPluginApi(pluginId)
    message.showApiSuccess(null, res, 'api.plugin.unloaded'); unloadPluginFrontend(pluginId); await loadPlugins(); bus.emit(bus_constant.UPDATE_PLUGIN_MENU)
  } catch (e) { if (e !== 'close') showRequestError(message, null, e, t('plugin.messages.unloadFailed')) }
  finally { lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [pluginId]: false } }
}

function resetDeleteCleanupOptions() {
  deleteCleanupOptions.value = {
    registered_data: false,
    object_storage: false,
    local_data: false,
  }
}

function handleDelete(pluginId: string) {
  const plugin = plugins.value.find(item => item.id === pluginId) || (selectedPlugin.value?.id === pluginId ? selectedPlugin.value : null)
  if (!plugin) return
  deletePendingPlugin.value = plugin
  resetDeleteCleanupOptions()
  deleteDialog.value = true
}

function setDeleteCleanupOption(key: DeleteCleanupOptionKey, value: boolean | null) {
  deleteCleanupOptions.value = {
    ...deleteCleanupOptions.value,
    [key]: Boolean(value),
  }
}

async function confirmDeletePlugin() {
  const plugin = deletePendingPlugin.value
  if (!plugin) return
  deleteLoading.value = true
  lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [plugin.id]: true }
  try {
    const res = await deletePluginApi(plugin.id, { ...deleteCleanupOptions.value })
    message.showApiSuccess(null, res, 'api.plugin.deleted')
    unloadPluginFrontend(plugin.id)
    deleteDialog.value = false
    detailDialog.value = false
    deletePendingPlugin.value = null
    selectedPlugin.value = null
    await loadPlugins()
    bus.emit(bus_constant.UPDATE_PLUGIN_MENU)
  } catch (e) {
    showRequestError(message, null, e, t('plugin.messages.deleteFailed'))
  } finally {
    deleteLoading.value = false
    lifecycleActionLoading.value = { ...lifecycleActionLoading.value, [plugin.id]: false }
  }
}

// ---- 内置插件清除数据 ----

function isBuiltinPlugin(plugin: PluginInfo | null | undefined): boolean {
  return plugin?.is_builtin === true
}

function purgeInProgressFor(pluginId: string): boolean {
  return purgeRunningPluginId.value === pluginId
}

function resetPurgeCleanupOptions() {
  purgeCleanupOptions.value = {
    registered_data: false,
    object_storage: false,
    local_data: false,
  }
}

function setPurgeCleanupOption(key: DeleteCleanupOptionKey, value: boolean | null) {
  purgeCleanupOptions.value = {
    ...purgeCleanupOptions.value,
    [key]: Boolean(value),
  }
}

/** 至少勾选一项清理范围才允许提交清除请求。 */
const canSubmitPurge = computed<boolean>(() => Object.values(purgeCleanupOptions.value).some(Boolean))

const purgeProgressPercent = computed<number>(() => {
  const progress = purgeProgress.value?.progress
  if (typeof progress !== 'number' || Number.isNaN(progress)) return 0
  return Math.max(0, Math.min(100, Math.round(progress)))
})

const purgeStepText = computed<string>(() => {
  const data = purgeProgress.value
  if (!data) return t('plugin.purgeDialog.progressTitle')
  const stepKey = PURGE_STEP_LABEL_KEYS[String(data.current_step || '')]
  if (!stepKey) return t('plugin.purgeDialog.progressTitle')
  if (typeof data.steps_done === 'number' && typeof data.steps_total === 'number') {
    return t('plugin.purgeDialog.progressStep', { done: data.steps_done, total: data.steps_total, step: t(stepKey) })
  }
  return t(stepKey)
})

function handlePurgeData(pluginId: string) {
  const plugin = plugins.value.find(item => item.id === pluginId) || (selectedPlugin.value?.id === pluginId ? selectedPlugin.value : null)
  if (!plugin) return
  purgePendingPlugin.value = plugin
  purgeProgress.value = null
  if (purgeRunningPluginId.value === plugin.id) {
    // 上次提交仍在后台执行：恢复进度视图并续接轮询，避免重复提交。
    purgePhase.value = 'progress'
    startPurgePolling(plugin.id)
    void pollPurgeProgress(plugin.id)
  } else {
    purgePhase.value = 'confirm'
    resetPurgeCleanupOptions()
  }
  purgeDialog.value = true
}

async function confirmPurgePluginData() {
  const plugin = purgePendingPlugin.value
  if (!plugin || !canSubmitPurge.value || purgeLoading.value) return
  purgeLoading.value = true
  try {
    const res = await purgePluginDataApi(plugin.id, { ...purgeCleanupOptions.value })
    message.showApiSuccess(null, res, 'api.plugin.purgeStarted')
    purgePhase.value = 'progress'
    purgeProgress.value = null
    purgeRunningPluginId.value = plugin.id
    startPurgePolling(plugin.id)
    // 清理开始后插件会被自动禁用，立即刷新列表让行内开关反映真实状态。
    void loadPlugins()
  } catch (e) {
    showRequestError(message, null, e, t('plugin.messages.purgeFailed'))
  } finally {
    purgeLoading.value = false
  }
}

function startPurgePolling(pluginId: string) {
  stopPurgePolling()
  purgePollFailures = 0
  purgePollTimer = setInterval(() => void pollPurgeProgress(pluginId), PURGE_POLL_INTERVAL_MS)
}

function stopPurgePolling() {
  if (purgePollTimer) {
    clearInterval(purgePollTimer)
    purgePollTimer = null
  }
}

async function pollPurgeProgress(pluginId: string) {
  try {
    const res = await getPluginPurgeProgressApi(pluginId)
    purgePollFailures = 0
    const data = res.data as PluginPurgeProgress | undefined
    if (!data || !data.status) return
    purgeProgress.value = data
    if (data.status === 'succeeded') finishPurgeSuccess()
    else if (data.status === 'failed') finishPurgeFailure()
  } catch (e) {
    // 信封 status=0（任务不存在）与网络抖动都会进入 reject：短暂容忍，连续失败才终止轮询。
    purgePollFailures += 1
    if (purgePollFailures >= PURGE_POLL_MAX_FAILURES) {
      finishPurgeFailure()
      showRequestError(message, null, e, t('plugin.messages.purgeProgressFailed'))
    }
  }
}

function finishPurgeSuccess() {
  stopPurgePolling()
  purgeRunningPluginId.value = null
  purgeDialog.value = false
  message.showSuccess(null, t('plugin.messages.purgeSucceeded'))
  void loadPlugins()
}

function finishPurgeFailure() {
  stopPurgePolling()
  purgeRunningPluginId.value = null
}

// 对话框关闭即停轮询；后台任务未到终态时保留 running 标记，重开对话框续接进度。
watch(purgeDialog, (open) => {
  if (!open) stopPurgePolling()
})

function handlePurgeVisibilityChange(): void {
  // 页面不可见时暂停清理进度轮询，恢复可见且对话框仍开启时立即续接。
  if (document.hidden) {
    stopPurgePolling()
  } else if (purgeDialog.value && purgeRunningPluginId.value) {
    startPurgePolling(purgeRunningPluginId.value)
    void pollPurgeProgress(purgeRunningPluginId.value)
  }
}

async function onSandboxConfirm() {
  sandboxDialog.value = false
  const action = sandboxPendingAction.value; const pluginId = sandboxPendingPluginId.value
  const enableDependencies = sandboxPendingEnableDependencies.value
  sandboxPendingAction.value = null; sandboxPendingPluginId.value = null; sandboxPendingEnableDependencies.value = false
  try {
    let res: PluginActionResponse | undefined
    if (action === 'install') res = await installPluginApi(pluginId!, true) as PluginActionResponse
    else if (action === 'enable') res = await enablePluginApi(pluginId!, true, enableDependencies)
    else if (action === 'reload') res = await reloadPluginApi(pluginId!, true)
    else if (action === 'upload') res = await uploadPluginApi(uploadFile.value!, true)
    else if (action === 'git') res = await awaitPluginGitTask((await installGitPluginApi(gitUrl.value, gitBranch.value || null, true)).data?.task_id as string)
    else if (action === 'upgrade') res = await awaitPluginGitTask((await upgradeGitPluginApi(pluginId!, true, permissionApprovedForPendingAction.value)).data?.task_id as string)
    if (await handleActionResponse(res, action!, pluginId!, true, enableDependencies)) return
    if (res) {
      // 后台任务终态失败不得当成成功收尾。
      if (res.status !== 1) { message.showApiError(null, res, t('plugin.messages.gitInstallFailed')); return }
      await finishPluginAction(action!, res, pluginId!)
    }
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.riskConfirmFailed')) }
}

async function showDetail(pluginId: string) {
  const version = ++detailRequestVersion
  try {
    const res = await getPluginDetailApi(pluginId)
    if (version !== detailRequestVersion) return
    selectedPlugin.value = res.data; detailErrorExpanded.value = false; detailDialog.value = true
  } catch (e) {
    if (version === detailRequestVersion) showRequestError(message, null, e, t('plugin.messages.detailLoadFailed'))
  }
}

function getPluginName(pluginId: string): string {
  const plugin = plugins.value.find(item => item.id === pluginId)
  return plugin?.name || pluginId
}

function openPermissionDialog(
  pluginId: string,
  pluginName: string,
  mode = 'manual',
  permissionDetails: PermissionDetail[] = [],
  pendingAction: string | null = null,
  confirmedSandbox = false,
  permissionApprovals: PermissionDetail[] = [],
  retryPluginId: string | null = null,
  enableDependencies = false,
) {
  permissionPluginId.value = pluginId; permissionPluginName.value = pluginName; permissionMode.value = mode
  pendingPermissionDetails.value = permissionDetails; pendingPermissionApprovals.value = permissionApprovals
  permissionPendingAction.value = pendingAction
  permissionPendingPluginId.value = pendingAction ? (retryPluginId || pluginId) : null
  permissionConfirmedSandbox.value = confirmedSandbox
  permissionPendingEnableDependencies.value = enableDependencies
  permissionApprovedForPendingAction.value = []; permissionDialog.value = true
}

function openAgreementDialog(
  pluginId: string,
  pluginName: string,
  action = 'enable',
  agreements: PluginAgreement[] = [],
  usageGuide: Record<string, string> | string | null = null,
  confirmedSandbox = false,
  retryPluginId: string | null = null,
  enableDependencies = false,
) {
  agreementPendingPluginId.value = pluginId; agreementPluginName.value = pluginName || pluginId
  agreementPendingAction.value = action; agreementPendingRetryPluginId.value = retryPluginId || pluginId
  agreementPendingEnableDependencies.value = enableDependencies; agreementConfirmedSandbox.value = confirmedSandbox
  pendingAgreements.value = agreements; pendingUsageGuide.value = usageGuide
  acceptedAgreementIds.value = []; agreementError.value = ''; agreementDialog.value = true
}

function agreementRequiredItems() { return (pendingAgreements.value || []).filter(item => item.required !== false) }
function canAcceptAgreements() { return agreementRequiredItems().every(item => acceptedAgreementIds.value.includes(item.id)) }
function getSafeAgreementUrl(value: unknown): string | undefined { return safeHttpUrl(value) ?? undefined }

function setAgreement(id: string, accepted: boolean) {
  const idx = acceptedAgreementIds.value.indexOf(id)
  if (accepted && idx < 0) acceptedAgreementIds.value.push(id)
  else if (!accepted && idx >= 0) acceptedAgreementIds.value.splice(idx, 1)
  agreementError.value = ''
}

async function onAgreementConfirm() {
  agreementError.value = ''
  if (!canAcceptAgreements()) { agreementError.value = t('plugin.agreement.requiredMissing'); return }
  const pluginId = agreementPendingPluginId.value!; const action = agreementPendingAction.value!
  const retryPluginId = agreementPendingRetryPluginId.value || pluginId
  const enableDependencies = agreementPendingEnableDependencies.value
  const confirmedSandbox = agreementConfirmedSandbox.value
  agreementLoading.value = true
  try {
    await acceptPluginAgreementsApi(pluginId, acceptedAgreementIds.value)
    agreementDialog.value = false; agreementConfirmedSandbox.value = false
    agreementPendingRetryPluginId.value = null; agreementPendingEnableDependencies.value = false
    await retryPendingAction(action, retryPluginId, confirmedSandbox, enableDependencies)
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.agreementAcceptFailed')) }
  finally { agreementLoading.value = false }
}

async function retryPendingAction(action: string, pluginId: string, confirmedSandbox = false, enableDependencies = false) {
  const approvedPermissions = permissionApprovedForPendingAction.value; permissionApprovedForPendingAction.value = []
  if (action === 'enable') {
    if (lifecycleActionLoading.value[pluginId]) return
    lifecycleActionLoading.value[pluginId] = true
    try {
      const res = await enablePluginApi(pluginId, confirmedSandbox, enableDependencies)
      if (await handleActionResponse(res, 'enable', pluginId, confirmedSandbox, enableDependencies)) return
      await finishPluginAction('enable', res, pluginId)
    } catch (error) {
      showRequestError(message, null, error, t('plugin.messages.enableFailed'))
    } finally {
      lifecycleActionLoading.value[pluginId] = false
    }
  } else if (action === 'reload') {
    const res = await reloadPluginApi(pluginId, confirmedSandbox)
    if (await handleActionResponse(res, 'reload', pluginId, confirmedSandbox)) return
    await finishPluginAction('reload', res, pluginId)
  } else if (action === 'install') {
    const res = await installPluginApi(pluginId, confirmedSandbox)
    if (await handleActionResponse(res, 'install', pluginId, confirmedSandbox)) return
    await finishPluginAction('install', res, pluginId)
  } else if (action === 'upload') {
    const res = await uploadPluginApi(uploadFile.value!, confirmedSandbox)
    if (await handleActionResponse(res, 'upload', pluginId, confirmedSandbox)) return
    uploadDialog.value = false; await finishPluginAction('upload', res, pluginId)
  } else if (action === 'git') {
    const res = await awaitPluginGitTask((await installGitPluginApi(gitUrl.value, gitBranch.value || null, confirmedSandbox)).data?.task_id as string)
    if (await handleActionResponse(res, 'git', pluginId, confirmedSandbox)) return
    if (res.status !== 1) { message.showApiError(null, res, t('plugin.messages.gitInstallFailed')); return }
    gitDialog.value = false; await finishPluginAction('git', res, pluginId)
  } else if (action === 'upgrade') {
    const res = await awaitPluginGitTask((await upgradeGitPluginApi(pluginId, confirmedSandbox, approvedPermissions)).data?.task_id as string)
    if (await handleActionResponse(res, 'upgrade', pluginId, confirmedSandbox)) return
    if (res.status !== 1) { message.showApiError(null, res, t('plugin.messages.gitUpgradeFailed')); return }
    await finishPluginAction('upgrade', res, pluginId)
    gitUpdateInfo.value = { ...gitUpdateInfo.value, [pluginId]: null }
  }
}

interface PermissionUpdatedPayload {
  pluginId?: string
  approvedPermissions?: string[]
  approvalMode?: string
}

async function onPermissionUpdated(payload: PermissionUpdatedPayload = {}) {
  await loadPlugins()
  const action = permissionPendingAction.value; const pluginId = permissionPendingPluginId.value || payload.pluginId
  const confirmedSandbox = permissionConfirmedSandbox.value
  const enableDependencies = permissionPendingEnableDependencies.value
  permissionApprovedForPendingAction.value = payload.approvedPermissions || []
  permissionPendingAction.value = null; permissionPendingPluginId.value = null; permissionConfirmedSandbox.value = false
  permissionPendingEnableDependencies.value = false
  if (action && pluginId) await retryPendingAction(action, pluginId, confirmedSandbox, enableDependencies)
  else if (payload.approvalMode === 'enable' && payload.pluginId) await handleEnable(payload.pluginId)
}

function openPackageDialog(pluginId: string, pluginName: string) {
  packagePluginId.value = pluginId; packagePluginName.value = pluginName; packageDialog.value = true
}

function openLogsDialog(pluginId: string, pluginName: string) {
  logsPluginId.value = pluginId; logsPluginName.value = pluginName; logsDialog.value = true
}

function hasDeclaredSettings(plugin: PluginInfo | null | undefined) {
  return Array.isArray(plugin?.settings) && plugin.settings.length > 0
}
function hasCustomConfigEntry(plugin: PluginInfo | null | undefined) {
  return !!(plugin?.config_entry && (plugin.config_entry.entry || plugin.config_entry.entry_file))
}
function hasConfigEntry(plugin: PluginInfo) {
  return !!(plugin && plugin.desired_status === 'enabled' && plugin.loaded && (hasCustomConfigEntry(plugin) || hasDeclaredSettings(plugin)))
}
function isGitPlugin(plugin: PluginInfo) { return plugin?.install_source?.type === 'git' && !!plugin.install_source?.url }
function hasGitUpdate(plugin: PluginInfo) { return !!gitUpdateInfo.value[plugin.id]?.has_update }

function scheduleGitUpdateChecks() {
  if (autoCheckTimer) clearTimeout(autoCheckTimer)
  const targets = (plugins.value || []).filter(plugin => isGitPlugin(plugin))
  if (targets.length === 0) return
  autoCheckTimer = setTimeout(() => { autoCheckTimer = null; autoCheckGitUpdates(targets) }, 400)
}

async function autoCheckGitUpdates(targets: PluginInfo[]) {
  for (const plugin of targets) {
    if (!plugin?.id || gitUpdateInfo.value[plugin.id]) continue
    try {
      const submitted = await checkPluginGitUpdateApi(plugin.id)
      const res = await awaitPluginGitTask(submitted.data?.task_id as string)
      if (res.status === 0) throw new Error(res.message || 'git update check failed')
      gitUpdateInfo.value = { ...gitUpdateInfo.value, [plugin.id]: res.data as unknown as PluginGitUpdateInfo }
    } catch (e) { gitUpdateInfo.value = { ...gitUpdateInfo.value, [plugin.id]: { has_update: false, error: true } } }
  }
}

async function checkGitUpdate(plugin: PluginInfo) {
  gitUpdateLoading.value = { ...gitUpdateLoading.value, [plugin.id]: true }
  try {
    const submitted = await checkPluginGitUpdateApi(plugin.id)
    const res = await awaitPluginGitTask(submitted.data?.task_id as string)
    if (res.status === 0) throw new Error(res.message || 'git update check failed')
    const info = res.data as unknown as PluginGitUpdateInfo
    gitUpdateInfo.value = { ...gitUpdateInfo.value, [plugin.id]: info }
    if (info?.has_update) message.showInfo(null, t('plugin.messages.gitUpdateAvailable'))
    else message.showSuccess(null, t('plugin.messages.gitAlreadyLatest'))
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.gitUpdateCheckFailed')) }
  finally { gitUpdateLoading.value = { ...gitUpdateLoading.value, [plugin.id]: false } }
}

async function handleUpgrade(pluginId: string) {
  try {
    const info = gitUpdateInfo.value[pluginId]
    if (info?.has_update) {
      if (info.requires_permission_approval) {
        openPermissionDialog(pluginId, getPluginName(pluginId), 'upgrade', info.permission_details || [], 'upgrade', false)
        return
      }
      await dialogs.confirm(t('plugin.git.upgradeConfirmTitle'), t('plugin.git.upgradeConfirmText', { current: (info.current_commit || '-').slice(0, 12), remote: (info.remote_commit || '-').slice(0, 12), version: info.remote_version || '-' }), 'primary')
    }
    const res = await awaitPluginGitTask((await upgradeGitPluginApi(pluginId)).data?.task_id as string)
    if (await handleActionResponse(res, 'upgrade', pluginId)) return
    if (res.status !== 1) { message.showApiError(null, res, t('plugin.messages.gitUpgradeFailed')); return }
    message.showApiSuccess(null, res, 'api.plugin.gitUpgraded'); await loadPlugins()
    gitUpdateInfo.value = { ...gitUpdateInfo.value, [pluginId]: null }; unloadPluginFrontend(pluginId); bus.emit(bus_constant.UPDATE_PLUGIN_MENU)
  } catch (e) { showRequestError(message, null, e, t('plugin.messages.gitUpgradeFailed')) }
}

function localizeText(value: Record<string, string> | string | null | undefined): string {
  if (!value) return ''
  if (typeof value === 'string') return value
  if (typeof value !== 'object') return String(value)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const localeValue = (window as any).$i18n?.locale
  const locale = localeValue && typeof localeValue === 'object' && 'value' in localeValue ? localeValue.value : localeValue
  return value[locale || 'zh-CN'] || value['zh-CN'] || value.en || Object.values(value).find(Boolean) || ''
}

function formatDateTime(value: string | null | undefined): string {
  return displayBrowserDateTime(value, value || '-')
}

function pluginErrorMessage(plugin: PluginInfo): string {
  if (!plugin || plugin.status !== 'error') return ''
  return plugin.error_message || plugin.runtime_error_message || plugin.last_error_message || t('plugin.messages.errorDetailMissing')
}

function pluginErrorSummary(plugin: PluginInfo): string {
  const text = pluginErrorMessage(plugin)
  if (!text) return ''
  return text.length > 120 ? `${text.slice(0, 120)}...` : text
}

async function openConfigDialog(plugin: PluginInfo) {
  const version = ++configRequestVersion
  const pluginId = plugin.id
  const isCurrent = () => version === configRequestVersion && configDialog.value && configPluginId.value === pluginId
  configPluginId.value = pluginId; configPluginName.value = plugin.name || pluginId
  configSaving.value = false
  configEntry.value = null; configComponent.value = null; configError.value = ''
  configSchema.value = {}; configValues.value = {}; initialConfigValues.value = {}
  configDialog.value = true; configLoading.value = true
  try {
    const res = await getPluginConfigApi(pluginId)
    if (!isCurrent()) return
    const data = res.data || {}
    configSchema.value = data.schema || {}
    configValues.value = { ...(data.values || {}) }
    initialConfigValues.value = { ...(data.values || {}) }
    const entry = data.entry || plugin.config_entry || null
    configEntry.value = entry
    const entryFile = configEntryFile(entry)
    if (entryFile) {
      const component = await loadPluginVueComponent(pluginId, entryFile, entry || {})
      if (!isCurrent()) return
      configComponent.value = markRaw(component)
    } else if (!Object.keys(configSchema.value).length) {
      throw new Error(t('plugin.config.noSettings'))
    }
  } catch (e: unknown) {
    if (!isCurrent()) return
    configError.value = e instanceof Error ? e.message : String(e)
    showRequestError(message, null, e, t('plugin.messages.configComponentLoadFailed'))
  } finally {
    if (isCurrent()) configLoading.value = false
  }
}

watch(configDialog, open => {
  if (!open) {
    ++configRequestVersion
    configLoading.value = false
    configSaving.value = false
  }
}, { flush: 'sync' })

watch(detailDialog, open => {
  if (!open) ++detailRequestVersion
}, { flush: 'sync' })

/**
 * config_entry 组件的 props。
 *
 * `apiBase` 传「本插件根」（`/api/plugins/<pluginId>`），与设置中心
 * PluginConfigPanel 保持同一契约：插件组件直接拼子路径即可，不必再
 * 自己把 plugin_id 拼进 URL。
 */
function configProps() {
  return {
    pluginId: configPluginId.value,
    apiBase: apiPluginsPath(`/${configPluginId.value}`),
    ...(configEntry.value?.props || {}),
  }
}

function configEntryFile(entry: PluginConfigEntryState): string {
  return String(entry?.entry_file || entry?.entry || '')
}

function fieldLabel(field: PluginConfigFieldMeta): string {
  return String(field.ui?.label || field.key)
}

function fieldHint(field: PluginConfigFieldMeta): string {
  return String(field.ui?.hint || '')
}

function fieldInputHint(field: PluginConfigFieldMeta): string {
  const hint = fieldHint(field)
  if (isMaskedSensitiveValue(field, configValues.value[field.key])) {
    return hint || t('plugin.config.maskedSensitiveHint')
  }
  return hint
}

function fieldComponent(field: PluginConfigFieldMeta): string {
  return String(field.ui?.component || '').toLowerCase()
}

function fieldOptions(field: PluginConfigFieldMeta) {
  return (field.ui?.options || []).map((item) => {
    if (item && typeof item === 'object') {
      return {
        title: resolveI18nText(item.title || item.label || item.value || ''),
        value: item.value,
      }
    }
    return { title: resolveI18nText(item), value: item }
  })
}

function isBooleanConfigField(field: PluginConfigFieldMeta): boolean {
  return field.data_type === 'bool' || field.data_type === 'boolean' || fieldComponent(field) === 'switch'
}

function isTextAreaConfigField(field: PluginConfigFieldMeta): boolean {
  return fieldComponent(field) === 'textarea' && !codeEditorLanguage(field)
}

/**
 * 读取插件配置项声明的代码编辑器语言。
 *
 * 插件在 `plugin.yaml` 中用 `ui.component_props.language` 声明即可获得
 * Monaco 编辑器；宿主不识别任何具体插件或字段。
 *
 * @param field 配置项元数据。
 * @returns 语言标识，未声明返回空串。
 */
function codeEditorLanguage(field: PluginConfigFieldMeta): string {
  const language = field.ui?.component_props?.language
  return typeof language === 'string' ? language.trim() : ''
}

/**
 * 判断插件配置项是否应以代码编辑器渲染。
 *
 * @param field 配置项元数据。
 * @returns 声明了语言返回 true。
 */
function isCodeEditorConfigField(field: PluginConfigFieldMeta): boolean {
  return fieldComponent(field) === 'textarea' && Boolean(codeEditorLanguage(field))
}

function configFieldInputType(field: PluginConfigFieldMeta): string {
  if (fieldComponent(field) === 'password') return 'password'
  if (['int', 'integer', 'float', 'number'].includes(String(field.data_type || '').toLowerCase()) || fieldComponent(field) === 'number') return 'number'
  return 'text'
}

function setConfigFieldValue(field: PluginConfigFieldMeta, value: unknown) {
  const type = String(field.data_type || '').toLowerCase()
  if (value !== '' && ['int', 'integer', 'float', 'number'].includes(type)) {
    configValues.value[field.key] = Number(value)
  } else {
    configValues.value[field.key] = value
  }
}

function valuesEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function isMaskedSensitiveValue(field: PluginConfigFieldMeta, value: unknown): boolean {
  return fieldComponent(field) === 'password' && typeof value === 'string' && value.includes('****')
}

async function saveGenericConfig() {
  if (!configPluginId.value || !configDialog.value || configSaving.value) return
  const version = configRequestVersion
  const pluginId = configPluginId.value
  const isCurrent = () => version === configRequestVersion && configDialog.value && configPluginId.value === pluginId
  const values: Record<string, unknown> = {}
  for (const field of genericConfigFields.value) {
    const current = configValues.value[field.key]
    const initial = initialConfigValues.value[field.key]
    if (isMaskedSensitiveValue(field, current)) continue
    if (!valuesEqual(current, initial)) values[field.key] = current
  }
  if (!Object.keys(values).length) {
    message.showSuccess(null, t('plugin.config.saved'))
    return
  }
  configSaving.value = true
  try {
    const res = await updatePluginConfigApi(configPluginId.value, values)
    if (!isCurrent()) return
    configValues.value = { ...(res.data?.values || configValues.value) }
    initialConfigValues.value = { ...configValues.value }
    message.showSuccess(null, t('plugin.config.saved'))
    await loadPlugins()
  } catch (e) {
    if (isCurrent()) showRequestError(message, null, e, t('plugin.config.saveFailed'))
  } finally {
    if (isCurrent()) configSaving.value = false
  }
}

onMounted(() => {
  loadPlugins()
  document.addEventListener('visibilitychange', handlePurgeVisibilityChange)
})
onBeforeUnmount(() => {
  ++configRequestVersion
  ++detailRequestVersion
  if (autoCheckTimer) { clearTimeout(autoCheckTimer); autoCheckTimer = null }
  stopPurgePolling()
  document.removeEventListener('visibilitychange', handlePurgeVisibilityChange)
})
</script>

<template>
  <div class="plugin-layout">
    <div class="plugin-toolbar">
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        :placeholder="$t('plugin.actions.searchPlaceholder')"
        density="comfortable"
        variant="outlined"
        hide-details
        single-line
        class="search"
      />
      <v-spacer/>
      <v-btn
        v-if="canViewGateway"
        variant="text"
        prepend-icon="mdi-transit-connection-variant"
        class="plugin-toolbar__gateway"
        data-testid="plugin-gateway-entry-btn"
        @click="router.push('/plugins/gateway')"
      >
        {{ $t('pluginGateway.entryButton') }}
      </v-btn>
      <v-btn
        variant="text"
        prepend-icon="mdi-tools"
        class="plugin-toolbar__devtools"
        @click="router.push('/plugins/devtools')"
      >
        {{ $t('routes.pluginDevtools') }}
      </v-btn>
      <v-menu>
        <template v-slot:activator="{ props }">
          <v-btn
            color="primary"
            variant="tonal"
            prepend-icon="mdi-plus"
            v-bind="props"
          >
            {{ $t('plugin.actions.installPlugin') }}
          </v-btn>
        </template>
        <v-list>
          <v-list-item @click="handleUpload" prepend-icon="mdi-upload">
            <v-list-item-title>{{ $t('plugin.installMethods.uploadPackage') }}</v-list-item-title>
            <v-list-item-subtitle>.zip / .tar.gz / .tgz</v-list-item-subtitle>
          </v-list-item>
          <v-list-item @click="handleGitInstall" prepend-icon="mdi-git">
            <v-list-item-title>{{ $t('plugin.installMethods.gitRepository') }}</v-list-item-title>
            <v-list-item-subtitle>{{ $t('plugin.installMethods.gitSubtitle') }}</v-list-item-subtitle>
          </v-list-item>
        </v-list>
      </v-menu>
      <v-tooltip :text="$t('plugin.actions.refresh')">
        <template v-slot:activator="{ props }">
          <v-btn
            color="primary"
            variant="tonal"
            icon
            v-bind="props"
            @click="loadPlugins"
            :loading="loading"
            class="ml-2"
          >
            <v-icon>mdi-refresh</v-icon>
          </v-btn>
        </template>
      </v-tooltip>
    </div>

    <div class="plugin-content">
      <div class="plugin-content__heading">
        <div>
          <div class="text-subtitle-1 font-weight-medium">{{ $t('plugin.lifecycle.installedPlugins') }}</div>
        </div>
        <span class="text-caption text-medium-emphasis">{{ filteredPlugins.length }}</span>
      </div>

          <div v-if="loading && plugins.length === 0" class="py-4">
            <AppSkeleton variant="list" :rows="5" />
          </div>

          <AppEmptyState
            v-else-if="filteredPlugins.length === 0"
            :illustration="search ? 'no-search-results' : 'no-plugins'"
            :title="search ? $t('plugin.empty.noMatch') : $t('plugin.empty.noInstalled')"
            compact
          />

          <v-list v-else class="plugin-list pa-0" lines="three">
        <template v-for="(group, gi) in groupedPlugins" :key="group.key">
          <div
            class="plugin-list__group"
            role="button"
            tabindex="0"
            :aria-expanded="!groupCollapsed(group.key)"
            @click="toggleGroup(group.key)"
            @keydown.enter.prevent="toggleGroup(group.key)"
            @keydown.space.prevent="toggleGroup(group.key)"
          >
            <v-icon size="16">{{ groupCollapsed(group.key) ? 'mdi-chevron-down' : 'mdi-chevron-up' }}</v-icon>
            <span class="plugin-list__group-title">{{ $t(`plugin.group.${group.key}`) }}</span>
            <span class="text-caption text-medium-emphasis ml-1">{{ group.plugins.length }}</span>
          </div>
          <template v-if="!groupCollapsed(group.key)">
            <template v-for="(plugin, pi) in group.plugins" :key="plugin.id">
              <v-list-item class="plugin-list__item" @click="showDetail(plugin.id)">
                <template v-slot:prepend>
                  <div class="plugin-list__icon">
                    <PluginIcon
                      :icon="plugin.icon || { type: 'mdi', value: 'mdi-puzzle-outline' }"
                      :size="30"
                    />
                  </div>
                </template>

                <v-list-item-title class="d-flex align-center flex-wrap ga-2">
                  <span>{{ plugin.name || plugin.id }}</span>
                  <v-chip
                    :color="getStatusInfo(plugin.status).color"
                    size="x-small"
                    variant="tonal"
                    label
                  >
                    {{ $t(getStatusInfo(plugin.status).labelKey) }}
                  </v-chip>
                  <v-chip v-if="hasGitUpdate(plugin)" size="x-small" color="primary" variant="tonal">
                    {{ $t('plugin.git.updateAvailable') }}
                  </v-chip>
                  <v-icon v-if="hasLifecycleWarning(plugin)" color="warning" size="16">mdi-alert-outline</v-icon>
                </v-list-item-title>
                <v-list-item-subtitle class="plugin-list__subtitle">
                  <div>v{{ plugin.version || '-' }}<span v-if="plugin.author"> · {{ plugin.author }}</span></div>
                  <div :class="plugin.status === 'error' ? 'text-error' : ''">{{ pluginStatusDescription(plugin) }}</div>
                </v-list-item-subtitle>

                <template v-slot:append>
                  <span v-if="lifecycleActionLoading[plugin.id]" role="status" class="d-flex align-center mr-3 text-primary text-body-2">
                    <v-progress-circular indeterminate size="18" width="2" class="mr-2" />
                    {{ t(isPluginEnabled(plugin) ? 'plugin.lifecycle.processing' : 'plugin.lifecycle.enabling') }}
                  </span>
                  <v-switch
                    :model-value="isPluginEnabled(plugin)"
                    :disabled="!!lifecycleActionLoading[plugin.id] || plugin.status === 'uninstalling'"
                    color="primary"
                    density="compact"
                    hide-details
                    @click.stop
                    @update:model-value="requestLifecycleChange(plugin, !!$event)"
                  />
                  <v-icon class="ml-1" size="18" color="grey">mdi-chevron-right</v-icon>
                </template>
              </v-list-item>
              <v-divider v-if="!(gi === groupedPlugins.length - 1 && pi === group.plugins.length - 1)"/>
            </template>
          </template>
        </template>
      </v-list>
    </div>

    <PluginLifecycleDialog
      v-model="lifecycleDialog"
      :plugin="lifecyclePendingPlugin"
      :action="lifecyclePendingAction"
      :loading="lifecyclePendingPlugin ? !!lifecycleActionLoading[lifecyclePendingPlugin.id] : false"
      @confirm="confirmLifecycleChange"
    />

    <SandboxConfirmDialog
      v-model="sandboxDialog"
      @confirm="onSandboxConfirm"
      @cancel="sandboxDialog = false"
    />

    <PermissionApproveDialog
      v-model="permissionDialog"
      :plugin-id="permissionPluginId"
      :plugin-name="permissionPluginName"
      :approval-mode="permissionMode"
      :permission-details="pendingPermissionDetails"
      :plugin-approvals="pendingPermissionApprovals"
      :defer-save="permissionPendingAction === 'upgrade'"
      @updated="onPermissionUpdated"
    />

    <v-dialog v-model="agreementDialog" max-width="820" scrollable>
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon size="20" color="primary">mdi-file-sign</v-icon>
          <span>{{ $t('plugin.agreement.title', {name: agreementPluginName}) }}</span>
          <v-spacer/>
          <v-btn icon variant="text" size="small" rounded="lg" :aria-label="$t('common.actions.close')" @click="agreementDialog = false">
            <v-icon size="18">mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-card-text>
          <v-alert type="info" variant="tonal" density="compact" class="mb-4">
            {{ $t('plugin.agreement.instruction') }}
          </v-alert>
          <div v-if="localizeText(pendingUsageGuide)" class="plugin-usage-guide mb-4">
            <div class="text-subtitle-2 mb-2">{{ $t('plugin.agreement.usageGuide') }}</div>
            <div class="text-body-2">{{ localizeText(pendingUsageGuide) }}</div>
          </div>
          <v-list density="compact" class="sm-outlined-list pa-0">
            <v-list-item v-for="agreement in pendingAgreements" :key="agreement.id">
              <template v-slot:prepend>
                <v-checkbox-btn
                  :model-value="acceptedAgreementIds.includes(agreement.id)"
                  color="primary"
                  @update:model-value="setAgreement(agreement.id, $event)"
                />
              </template>
              <v-list-item-title class="d-flex align-center flex-wrap ga-2">
                <span>{{ localizeText(agreement.title) }}</span>
                <v-chip size="x-small" color="info" variant="tonal">
                  {{ agreement.type || 'agreement' }}
                </v-chip>
                <v-chip size="x-small" :color="agreement.required === false ? 'grey' : 'primary'" variant="tonal">
                  {{ agreement.required === false ? $t('plugin.permission.optional') : $t('plugin.permission.required') }}
                </v-chip>
                <v-chip size="x-small" variant="tonal">v{{ agreement.version || '1' }}</v-chip>
              </v-list-item-title>
              <v-list-item-subtitle class="agreement-content">
                <div v-if="localizeText(agreement.summary)" class="font-weight-medium">
                  {{ localizeText(agreement.summary) }}
                </div>
                {{ localizeText(agreement.content) }}
                <div v-if="getSafeAgreementUrl(agreement.url)" class="mt-1">
                  <a :href="getSafeAgreementUrl(agreement.url)" target="_blank" rel="noopener noreferrer">{{ getSafeAgreementUrl(agreement.url) }}</a>
                </div>
              </v-list-item-subtitle>
            </v-list-item>
          </v-list>
          <v-alert
            v-if="!canAcceptAgreements() || agreementError"
            type="warning"
            variant="tonal"
            density="compact"
            class="mt-4"
          >
            {{ agreementError || $t('plugin.agreement.requiredMissing') }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="agreementDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn
            color="primary"
            variant="tonal"
            :loading="agreementLoading"
            :disabled="!canAcceptAgreements()"
            @click="onAgreementConfirm"
          >
            {{ $t('plugin.actions.acceptAndContinue') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <PackageManageDialog
      v-model="packageDialog"
      :plugin-id="packagePluginId"
      :plugin-name="packagePluginName"
    />
    <PluginLogsDialog
      v-model="logsDialog"
      :plugin-id="logsPluginId"
      :plugin-name="logsPluginName"
    />

    <v-dialog v-model="deleteDialog" max-width="620">
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon size="20" color="error">mdi-delete-alert-outline</v-icon>
          <span>{{ $t('plugin.deleteDialog.title') }}</span>
        </v-card-title>
        <v-card-text>
          <div class="text-body-2 text-medium-emphasis mb-3">
            {{ $t('plugin.deleteDialog.message', { name: deletePendingPlugin?.name || deletePendingPlugin?.id || '-' }) }}
          </div>
          <v-alert type="warning" variant="tonal" density="comfortable" class="mb-4">
            {{ $t('plugin.deleteDialog.warning') }}
          </v-alert>
          <v-list density="comfortable" lines="three" class="plugin-delete-options">
            <v-list-item
              v-for="item in deleteCleanupItems"
              :key="item.key"
              class="plugin-delete-option"
            >
              <template v-slot:prepend>
                <v-checkbox-btn
                  :model-value="deleteCleanupOptions[item.key]"
                  color="error"
                  @update:model-value="setDeleteCleanupOption(item.key, $event)"
                />
              </template>
              <v-list-item-title class="plugin-delete-option__title">
                <v-icon size="18" class="mr-2">{{ item.icon }}</v-icon>
                <span>{{ item.title }}</span>
              </v-list-item-title>
              <v-list-item-subtitle>{{ item.description }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" :disabled="deleteLoading" @click="deleteDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="tonal" :loading="deleteLoading" @click="confirmDeletePlugin">
            {{ $t('plugin.deleteDialog.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 内置插件清除数据：仅清运行数据，源码目录与插件身份保留 -->
    <v-dialog v-model="purgeDialog" max-width="620">
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon size="20" color="error">mdi-database-remove-outline</v-icon>
          <span>{{ $t('plugin.purgeDialog.title') }}</span>
        </v-card-title>
        <v-card-text>
          <template v-if="purgePhase === 'confirm'">
            <div class="text-body-2 text-medium-emphasis mb-3">
              {{ $t('plugin.purgeDialog.message', { name: purgePendingPlugin?.name || purgePendingPlugin?.id || '-' }) }}
            </div>
            <v-alert type="warning" variant="tonal" density="comfortable" class="mb-4">
              {{ $t('plugin.purgeDialog.warning') }}
            </v-alert>
            <v-list density="comfortable" lines="three" class="plugin-delete-options">
              <v-list-item
                v-for="item in deleteCleanupItems"
                :key="item.key"
                class="plugin-delete-option"
              >
                <template v-slot:prepend>
                  <v-checkbox-btn
                    :model-value="purgeCleanupOptions[item.key]"
                    color="error"
                    @update:model-value="setPurgeCleanupOption(item.key, $event)"
                  />
                </template>
                <v-list-item-title class="plugin-delete-option__title">
                  <v-icon size="18" class="mr-2">{{ item.icon }}</v-icon>
                  <span>{{ item.title }}</span>
                </v-list-item-title>
                <v-list-item-subtitle>{{ item.description }}</v-list-item-subtitle>
              </v-list-item>
            </v-list>
            <v-alert
              v-if="!canSubmitPurge"
              type="info"
              variant="tonal"
              density="compact"
              class="mt-4"
            >
              {{ $t('plugin.purgeDialog.requireOption') }}
            </v-alert>
          </template>
          <template v-else>
            <div class="text-center py-4">
              <div class="text-subtitle-1 mb-3">{{ $t('plugin.purgeDialog.progressTitle') }}</div>
              <v-progress-linear
                :model-value="purgeProgressPercent"
                color="primary"
                height="8"
                rounded
              />
              <div class="text-caption text-medium-emphasis mt-3">{{ purgeStepText }}</div>
            </div>
            <v-alert
              v-if="purgeProgress?.status === 'failed'"
              type="error"
              variant="tonal"
              density="comfortable"
            >
              {{ $t('plugin.purgeDialog.progressFailed', { error: purgeProgress?.error || $t('plugin.messages.errorDetailMissing') }) }}
            </v-alert>
          </template>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <template v-if="purgePhase === 'confirm'">
            <v-btn variant="text" :disabled="purgeLoading" @click="purgeDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
            <v-btn
              color="error"
              variant="tonal"
              :loading="purgeLoading"
              :disabled="!canSubmitPurge"
              @click="confirmPurgePluginData"
            >
              {{ $t('plugin.purgeDialog.confirm') }}
            </v-btn>
          </template>
          <template v-else>
            <v-btn variant="text" @click="purgeDialog = false">{{ $t('common.actions.close') }}</v-btn>
          </template>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="configDialog" max-width="920" scrollable>
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon size="20" color="primary">{{ configEntry?.icon || 'mdi-cog-outline' }}</v-icon>
          <span>{{ configEntry?.title || $t('plugin.config.title', {name: configPluginName}) }}</span>
          <v-spacer/>
          <v-btn icon variant="text" size="small" rounded="lg" :aria-label="$t('common.actions.close')" @click="configDialog = false">
            <v-icon size="18">mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        <v-card-text class="config-dialog-body">
          <div v-if="configLoading" class="text-center py-8">
            <v-progress-circular indeterminate color="primary"/>
            <div class="mt-2 text-grey">{{ $t('plugin.config.loading') }}</div>
          </div>
          <v-alert
            v-else-if="configError"
            type="error"
            variant="tonal"
            density="comfortable"
          >
            {{ $t('plugin.config.loadFailed', {error: configError}) }}
          </v-alert>
          <component
            v-else-if="configComponent"
            :is="configComponent"
            v-bind="configProps()"
          />
          <v-form
            v-else-if="genericConfigFields.length"
            class="plugin-config-form"
            @submit.prevent="saveGenericConfig"
          >
            <div
              v-for="field in genericConfigFields"
              :key="field.key"
              class="plugin-config-form__field"
            >
              <v-switch
                v-if="isBooleanConfigField(field)"
                :model-value="Boolean(configValues[field.key])"
                :label="fieldLabel(field)"
                :hint="fieldHint(field)"
                :persistent-hint="Boolean(fieldHint(field))"
                :disabled="Boolean(field.ui?.readonly) || configSaving"
                color="primary"
                @update:model-value="setConfigFieldValue(field, $event)"
              />
              <v-select
                v-else-if="fieldOptions(field).length"
                :model-value="configValues[field.key]"
                :items="fieldOptions(field)"
                item-title="title"
                item-value="value"
                :label="fieldLabel(field)"
                :hint="fieldHint(field)"
                :persistent-hint="Boolean(fieldHint(field))"
                :disabled="Boolean(field.ui?.readonly) || configSaving"
                variant="outlined"
                density="comfortable"
                @update:model-value="setConfigFieldValue(field, $event)"
              />
              <CodeEditor
                v-else-if="isCodeEditorConfigField(field)"
                :model-value="String(configValues[field.key] ?? '')"
                :language="codeEditorLanguage(field) as EditorLanguage"
                :label="fieldLabel(field)"
                :height="180"
                :read-only="Boolean(field.ui?.readonly) || configSaving"
                @update:model-value="setConfigFieldValue(field, $event)"
              />
              <v-textarea
                v-else-if="isTextAreaConfigField(field)"
                :model-value="configValues[field.key]"
                :label="fieldLabel(field)"
                :hint="fieldHint(field)"
                :persistent-hint="Boolean(fieldHint(field))"
                :disabled="Boolean(field.ui?.readonly) || configSaving"
                variant="outlined"
                rows="3"
                auto-grow
                @update:model-value="setConfigFieldValue(field, $event)"
              />
              <v-text-field
                v-else
                :model-value="configValues[field.key]"
                :type="configFieldInputType(field)"
                :label="fieldLabel(field)"
                :hint="fieldInputHint(field)"
                :persistent-hint="Boolean(fieldInputHint(field))"
                :disabled="Boolean(field.ui?.readonly) || configSaving"
                variant="outlined"
                density="comfortable"
                @update:model-value="setConfigFieldValue(field, $event)"
              />
            </div>
          </v-form>
          <v-alert
            v-else
            type="info"
            variant="tonal"
            density="comfortable"
          >
            {{ $t('plugin.config.noComponent') }}
          </v-alert>
        </v-card-text>
        <v-divider v-if="!configLoading && !configError && !configComponent && genericConfigFields.length"/>
        <v-card-actions v-if="!configLoading && !configError && !configComponent && genericConfigFields.length">
          <v-spacer/>
          <v-btn variant="text" @click="configDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="tonal" :loading="configSaving" @click="saveGenericConfig">
            {{ $t('common.actions.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="detailDialog" max-width="680" scrollable>
      <v-card v-if="selectedPlugin" class="plugin-detail-dialog">
        <div class="plugin-detail__topbar">
          <div class="plugin-detail__topbar-main">
            <div class="plugin-detail__icon plugin-detail__icon--header">
              <PluginIcon
                :icon="selectedPlugin.icon || { type: 'mdi', value: 'mdi-puzzle-outline' }"
                :size="20"
              />
            </div>
            <div class="plugin-detail__identity">
              <div class="plugin-detail__title-row">
                <h2>{{ selectedPlugin.name || selectedPlugin.id }}</h2>
                <v-chip
                  :color="getStatusInfo(selectedPlugin.status).color"
                  size="x-small"
                  variant="tonal"
                  rounded="lg"
                  class="plugin-detail__status-chip"
                >
                  <v-icon start size="12">{{ getStatusInfo(selectedPlugin.status).icon }}</v-icon>
                  {{ $t(getStatusInfo(selectedPlugin.status).labelKey) }}
                </v-chip>
              </div>
              <p class="plugin-detail__meta-line">
                <span>{{ selectedPlugin.id }}</span>
                <span class="plugin-detail__dot" aria-hidden="true">·</span>
                <span>v{{ selectedPlugin.version || '-' }}</span>
              </p>
            </div>
          </div>
          <v-btn
            icon
            variant="text"
            size="small"
            rounded="lg"
            :aria-label="$t('common.actions.close')"
            @click="detailDialog = false"
          >
            <v-icon size="18">mdi-close</v-icon>
          </v-btn>
        </div>

        <v-card-text class="plugin-detail__body">
          <div class="plugin-detail__actions">
            <v-btn
              :color="isPluginEnabled(selectedPlugin) ? 'warning' : 'primary'"
              :variant="isPluginEnabled(selectedPlugin) ? 'tonal' : 'flat'"
              rounded="lg"
              density="comfortable"
              :loading="!!lifecycleActionLoading[selectedPlugin.id]"
              :disabled="selectedPlugin.status === 'uninstalling'"
              @click="requestLifecycleChange(selectedPlugin, !isPluginEnabled(selectedPlugin))"
            >
              <v-icon start size="18">{{ isPluginEnabled(selectedPlugin) ? 'mdi-pause-circle-outline' : 'mdi-play-circle-outline' }}</v-icon>
              {{ isPluginEnabled(selectedPlugin) ? $t('plugin.actions.disable') : $t('plugin.actions.enable') }}
            </v-btn>
            <v-btn
              v-if="hasConfigEntry(selectedPlugin)"
              color="primary"
              variant="tonal"
              rounded="lg"
              density="comfortable"
              @click="openConfigDialog(selectedPlugin)"
            >
              <v-icon start size="18">mdi-cog-outline</v-icon>
              {{ $t('plugin.actions.configure') }}
            </v-btn>
            <v-btn
              variant="outlined"
              rounded="lg"
              density="comfortable"
              class="plugin-detail__tool-btn"
              @click="openPermissionDialog(selectedPlugin.id, selectedPlugin.name || selectedPlugin.id)"
            >
              <v-icon start size="18">mdi-shield-key-outline</v-icon>
              {{ $t('plugin.actions.permissionApproval') }}
            </v-btn>
            <v-btn
              variant="outlined"
              rounded="lg"
              density="comfortable"
              class="plugin-detail__tool-btn"
              @click="openPackageDialog(selectedPlugin.id, selectedPlugin.name || selectedPlugin.id)"
            >
              <v-icon start size="18">mdi-package-variant</v-icon>
              {{ $t('plugin.actions.packageManage') }}
            </v-btn>
            <v-btn
              variant="outlined"
              rounded="lg"
              density="comfortable"
              class="plugin-detail__tool-btn"
              @click="openLogsDialog(selectedPlugin.id, selectedPlugin.name || selectedPlugin.id)"
            >
              <v-icon start size="18">mdi-text-box-search-outline</v-icon>
              {{ $t('plugin.actions.serviceLogs') }}
            </v-btn>
            <v-menu location="bottom end">
              <template #activator="{ props: menuProps }">
                <v-btn
                  v-bind="menuProps"
                  variant="outlined"
                  rounded="lg"
                  density="comfortable"
                  class="plugin-detail__tool-btn plugin-detail__more-btn"
                  :disabled="selectedPlugin.status === 'uninstalling'"
                >
                  <v-icon start size="18">mdi-dots-horizontal</v-icon>
                  {{ $t('common.actions.more') }}
                </v-btn>
              </template>
              <v-list density="compact" rounded="lg" class="plugin-detail__more-menu">
                <v-list-item
                  prepend-icon="mdi-refresh"
                  :title="$t('plugin.actions.reload')"
                  :disabled="!!lifecycleActionLoading[selectedPlugin.id] || selectedPlugin.status === 'uninstalling'"
                  @click="handleReload(selectedPlugin.id)"
                />
                <v-list-item
                  prepend-icon="mdi-power-plug-off-outline"
                  base-color="warning"
                  :title="$t('plugin.actions.unload')"
                  :disabled="!!lifecycleActionLoading[selectedPlugin.id] || selectedPlugin.status === 'uninstalling'"
                  @click="handleUnload(selectedPlugin.id)"
                />
              </v-list>
            </v-menu>
          </div>

          <div
            v-if="selectedPlugin.menu_policy_issues?.length || selectedPlugin.status === 'error' || hardBlockingDependencies(selectedPlugin).length || autoEnableDependencies(selectedPlugin).length || enabledDependents(selectedPlugin).length"
            class="plugin-detail__notices"
          >
            <v-alert
              v-if="selectedPlugin.menu_policy_issues?.length"
              type="warning"
              variant="tonal"
              density="compact"
              rounded="lg"
              class="plugin-detail__alert"
            >
              <div class="font-weight-medium mb-1">{{ $t('plugin.messages.menuPolicyIssuesTitle') }}</div>
              <ul class="plugin-menu-policy-issues">
                <li v-for="(issue, issueIndex) in selectedPlugin.menu_policy_issues" :key="issueIndex">{{ issue }}</li>
              </ul>
            </v-alert>

            <div v-if="selectedPlugin.status === 'error'" class="plugin-error-panel">
              <div class="plugin-error-panel-header">
                <v-icon size="18" color="error">mdi-alert-circle</v-icon>
                <span>{{ $t('plugin.fields.errorMessage') }}</span>
                <v-spacer/>
                <v-btn
                  v-if="pluginErrorMessage(selectedPlugin).length > 240"
                  size="x-small"
                  variant="text"
                  color="error"
                  @click="detailErrorExpanded = !detailErrorExpanded"
                >
                  {{ detailErrorExpanded ? $t('plugin.actions.collapseError') : $t('plugin.actions.expandError') }}
                </v-btn>
              </div>
              <pre class="plugin-error-detail mb-0" :class="{collapsed: !detailErrorExpanded}">{{ pluginErrorMessage(selectedPlugin) }}</pre>
            </div>

            <v-alert
              v-if="hardBlockingDependencies(selectedPlugin).length"
              type="warning"
              variant="tonal"
              density="compact"
              rounded="lg"
              class="plugin-detail__alert"
            >
              {{ $t('plugin.lifecycle.enableBlocked') }}
            </v-alert>
            <v-alert
              v-else-if="autoEnableDependencies(selectedPlugin).length"
              type="info"
              variant="tonal"
              density="compact"
              rounded="lg"
              class="plugin-detail__alert"
            >
              {{ $t('plugin.lifecycle.enableDependenciesConfirm') }}
            </v-alert>
            <v-alert
              v-if="enabledDependents(selectedPlugin).length"
              type="info"
              variant="tonal"
              density="compact"
              rounded="lg"
              class="plugin-detail__alert"
            >
              {{ $t('plugin.lifecycle.disableBlocked') }}
            </v-alert>
          </div>

          <section class="plugin-detail__section">
            <div class="plugin-detail__section-title">{{ $t('plugin.lifecycle.about') }}</div>
            <p class="plugin-detail__description">
              {{ selectedPlugin.description || $t('plugin.empty.noDescription') }}
            </p>
            <div v-if="localizeText(selectedPlugin.usage_guide)" class="plugin-detail__guide">
              <div class="plugin-detail__guide-label">{{ $t('plugin.fields.usageGuide') }}</div>
              <p class="plugin-detail__guide-text">{{ localizeText(selectedPlugin.usage_guide) }}</p>
            </div>

            <dl class="plugin-detail__meta-grid">
              <div class="plugin-detail__meta-item">
                <dt>{{ $t('plugin.fields.author') }}</dt>
                <dd>{{ selectedPlugin.author || '-' }}</dd>
              </div>
              <div v-if="selectedPlugin.installed_at" class="plugin-detail__meta-item">
                <dt>{{ $t('plugin.fields.installedAt') }}</dt>
                <dd>{{ formatDateTime(selectedPlugin.installed_at) }}</dd>
              </div>
              <div class="plugin-detail__meta-item">
                <dt>{{ $t('plugin.fields.runtime') }}</dt>
                <dd>
                  <v-chip
                    :color="selectedPlugin.loaded ? 'success' : 'warning'"
                    size="x-small"
                    variant="tonal"
                    rounded="lg"
                  >
                    {{ selectedPlugin.loaded ? $t('plugin.runtime.loaded') : $t('plugin.runtime.notLoaded') }}
                  </v-chip>
                </dd>
              </div>
              <div class="plugin-detail__meta-item">
                <dt>{{ $t('plugin.fields.sandbox') }}</dt>
                <dd>
                  <v-chip
                    :color="selectedPlugin.sandbox_disabled ? 'warning' : 'success'"
                    size="x-small"
                    variant="tonal"
                    rounded="lg"
                  >
                    {{ selectedPlugin.sandbox_disabled ? $t('plugin.sandbox.disabled') : $t('plugin.sandbox.enabled') }}
                  </v-chip>
                </dd>
              </div>
            </dl>
          </section>

          <section v-if="pluginDependencies(selectedPlugin).length" class="plugin-detail__section">
            <div class="plugin-detail__section-header">
              <div class="plugin-detail__section-title">{{ $t('plugin.lifecycle.dependencies') }}</div>
              <span class="plugin-detail__section-count">{{ pluginDependencies(selectedPlugin).length }}</span>
            </div>
            <div class="plugin-detail__relation-list">
              <div
                v-for="dependency in pluginDependencies(selectedPlugin)"
                :key="dependency.id"
                class="plugin-detail__relation-item"
              >
                <div class="plugin-detail__relation-main">
                  <div class="plugin-detail__relation-title">{{ dependency.id }}</div>
                  <div class="plugin-detail__relation-sub">
                    {{ $t(dependencyStatusKey(dependency), { required: dependency.version || '-', installed: dependency.installed_version || '-' }) }}
                  </div>
                </div>
                <v-icon :color="getHardBlockingDependencies([dependency]).length ? 'error' : dependency.enabled ? 'success' : 'warning'" size="18">
                  {{ getHardBlockingDependencies([dependency]).length ? 'mdi-alert-circle-outline' : dependency.enabled ? 'mdi-check-circle-outline' : 'mdi-link-plus' }}
                </v-icon>
              </div>
            </div>
          </section>

          <section v-if="enabledDependents(selectedPlugin).length" class="plugin-detail__section">
            <div class="plugin-detail__section-header">
              <div class="plugin-detail__section-title">{{ $t('plugin.lifecycle.enabledDependents') }}</div>
              <span class="plugin-detail__section-count">{{ enabledDependents(selectedPlugin).length }}</span>
            </div>
            <div class="plugin-detail__relation-list">
              <div
                v-for="dependent in enabledDependents(selectedPlugin)"
                :key="dependent.id"
                class="plugin-detail__relation-item"
              >
                <div class="plugin-detail__relation-main">
                  <div class="plugin-detail__relation-title">{{ dependent.name || dependent.id }}</div>
                  <div class="plugin-detail__relation-sub">{{ dependent.id }} · v{{ dependent.version || '-' }}</div>
                </div>
                <v-chip size="x-small" color="success" variant="tonal" rounded="lg">
                  {{ $t('plugin.status.enabled') }}
                </v-chip>
              </div>
            </div>
          </section>

          <section v-if="selectedPlugin.install_source?.type === 'git'" class="plugin-detail__section">
            <div class="plugin-detail__section-title">{{ $t('plugin.fields.installSource') }}</div>
            <div class="plugin-detail__relation-list">
              <div class="plugin-detail__relation-item">
                <div class="plugin-detail__relation-main">
                  <div class="plugin-detail__relation-title plugin-detail__relation-url">{{ selectedPlugin.install_source.url }}</div>
                  <div class="plugin-detail__relation-sub">
                    {{ selectedPlugin.install_source.branch || '-' }} / {{ (selectedPlugin.install_source.commit || '').slice(0, 12) || '-' }}
                  </div>
                </div>
                <v-btn
                  v-if="hasGitUpdate(selectedPlugin)"
                  color="primary"
                  size="small"
                  variant="tonal"
                  rounded="lg"
                  @click="handleUpgrade(selectedPlugin.id)"
                >
                  {{ $t('plugin.actions.upgrade') }}
                </v-btn>
                <v-btn
                  v-else
                  size="small"
                  variant="outlined"
                  rounded="lg"
                  :loading="!!gitUpdateLoading[selectedPlugin.id]"
                  @click="checkGitUpdate(selectedPlugin)"
                >
                  {{ $t('plugin.actions.checkUpdate') }}
                </v-btn>
              </div>
            </div>
          </section>
        </v-card-text>

        <v-card-actions class="plugin-detail__footer">
          <!-- 内置插件随源码交付、不可卸载：危险区只提供清除数据入口 -->
          <v-btn
            v-if="isBuiltinPlugin(selectedPlugin)"
            color="error"
            variant="text"
            rounded="lg"
            density="comfortable"
            :disabled="purgeInProgressFor(selectedPlugin.id)"
            @click="handlePurgeData(selectedPlugin.id)"
          >
            <v-icon start size="18">mdi-database-remove-outline</v-icon>
            {{ $t('plugin.purgeDialog.title') }}
          </v-btn>
          <v-btn
            v-else-if="selectedPlugin.status !== 'uninstalling'"
            color="error"
            variant="text"
            rounded="lg"
            density="comfortable"
            @click="handleDelete(selectedPlugin.id)"
          >
            <v-icon start size="18">mdi-delete-outline</v-icon>
            {{ $t('plugin.actions.deletePlugin') }}
          </v-btn>
          <v-spacer/>
          <v-btn
            variant="tonal"
            rounded="lg"
            density="comfortable"
            @click="detailDialog = false"
          >
            {{ $t('common.actions.close') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="uploadDialog" max-width="500">
      <v-card>
        <v-card-title>{{ $t('plugin.installMethods.uploadTitle') }}</v-card-title>
        <v-card-text>
          <v-file-input
            v-model="uploadFile"
            :label="$t('plugin.fields.selectPackage')"
            accept=".zip,.tar.gz,.tgz"
            prepend-icon="mdi-upload"
            outlined
            :error-messages="uploadFileErrors"
            @update:model-value="uploadFileErrors = []"
          />
          <v-alert type="info" variant="tonal" density="compact" class="mt-2">
            <span style="white-space: pre-line">{{ $t('plugin.installMethods.uploadHint') }}</span>
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="uploadDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="tonal" :loading="uploadLoading" :disabled="!uploadFile" @click="submitUpload">{{ $t('plugin.actions.install') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="gitDialog" max-width="500">
      <v-card>
        <v-card-title>{{ $t('plugin.installMethods.gitTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="gitUrl"
            :label="$t('plugin.fields.gitUrl')"
            placeholder="https://github.com/example/plugin.git"
            prepend-icon="mdi-git"
            :error-messages="gitUrlErrors"
            outlined
            @update:model-value="gitUrlErrors = []"
          />
          <v-text-field
            v-model="gitBranch"
            :label="$t('plugin.fields.branch')"
            placeholder="main"
            prepend-icon="mdi-source-branch"
            outlined
          />
          <v-alert type="info" variant="tonal" density="compact">
            {{ $t('plugin.installMethods.gitHint') }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="gitDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="tonal" :loading="gitLoading" :disabled="!gitUrl" @click="submitGitInstall">{{ $t('plugin.actions.install') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.plugin-layout {
  height: 100%;
  overflow-y: auto;
  padding: 20px 24px 24px;
}
.plugin-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin: 0 0 20px;
}
.plugin-toolbar .search {
  flex: 1 1 280px;
  max-width: 440px;
  min-width: 220px;
}
.plugin-toolbar__devtools {
  flex: 0 0 auto;
}
@media (max-width: 600px) {
  .plugin-layout {
    padding: 16px 12px;
  }
  .plugin-toolbar {
    gap: 8px;
  }
  .plugin-toolbar .search {
    flex-basis: 100%;
    max-width: none;
  }
  .plugin-toolbar .v-spacer {
    display: none;
  }
  .plugin-toolbar .v-btn {
    padding-inline: 8px;
  }
}
.plugin-delete-options {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
}
.plugin-delete-option + .plugin-delete-option {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.plugin-delete-option__title {
  display: flex;
  align-items: center;
  min-width: 0;
  white-space: normal;
}
.plugin-delete-option :deep(.v-list-item-subtitle) {
  display: block;
  -webkit-line-clamp: unset;
  -webkit-box-orient: initial;
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.5;
}

.plugin-content {
  min-width: 0;
}
.plugin-layout:has(> .plugin-content > .app-empty-state),
.plugin-content:has(> .app-empty-state) {
  display: flex;
  flex-direction: column;
}
.plugin-content:has(> .app-empty-state),
.plugin-content > .app-empty-state {
  flex: 1 0 auto;
}
.plugin-content__heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
}
.plugin-list {
  overflow: hidden;
  border: 0;
  border-radius: 0;
  background: transparent;
}
.plugin-list__item {
  min-height: 86px;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}
.plugin-list__item:hover {
  background: rgba(var(--v-theme-primary), 0.05);
}
.plugin-list__icon,
.plugin-detail__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
}
.plugin-list__icon {
  width: 50px;
  height: 50px;
  border-radius: 13px;
  margin-right: 14px;
}
.plugin-list__subtitle {
  display: grid;
  gap: 2px;
  margin-top: 3px;
}
.plugin-detail__topbar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}
.plugin-detail__topbar :deep(> .v-btn--icon) {
  width: 32px;
  height: 32px;
}
.plugin-detail__topbar-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.plugin-detail__identity {
  min-width: 0;
  flex: 1;
}
.plugin-detail__title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.plugin-detail__topbar h2 {
  margin: 0;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.plugin-detail__status-chip {
  flex-shrink: 0;
  font-weight: 600;
}
.plugin-detail__meta-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 1px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 11.5px;
  line-height: 1.25;
}
.plugin-detail__dot {
  opacity: 0.6;
}
.plugin-detail__body {
  padding: 14px 18px 18px !important;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.plugin-menu-policy-issues {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.plugin-detail__icon {
  width: 50px;
  height: 50px;
  border-radius: 12px;
}
.plugin-detail__icon--header {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  margin-right: 0;
}
.plugin-detail__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
/* 长本地化文案（如 Permission Approval）需要换行，否则会溢出按钮并遮挡相邻按钮 */
.plugin-detail__actions :deep(.v-btn) {
  height: auto;
  min-height: 36px;
  max-width: 100%;
  padding: 6px 12px;
  font-size: 13px;
  font-weight: 500;
}
.plugin-detail__actions :deep(.v-btn__content) {
  min-width: 0;
  white-space: normal;
  line-height: 1.25;
  text-align: center;
}
.plugin-detail__tool-btn {
  border-color: rgba(var(--v-border-color), 0.22) !important;
  color: rgba(var(--v-theme-on-surface), 0.86) !important;
}
.plugin-detail__tool-btn:hover {
  border-color: rgba(var(--v-theme-primary), 0.45) !important;
  background: rgba(var(--v-theme-primary), 0.05) !important;
}
.plugin-detail__notices {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.plugin-detail__alert {
  flex: 0 0 auto !important;
  font-size: 13px;
  line-height: 1.45;
}
.plugin-detail__alert :deep(.v-alert__prepend) {
  align-self: center;
  margin-inline-end: 10px;
}
.plugin-detail__section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.plugin-detail__section-header {
  display: flex;
  align-items: center;
  gap: 8px;
}
.plugin-detail__section-title {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.plugin-detail__section-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}
.plugin-detail__description {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.88);
  font-size: 14px;
  line-height: 1.6;
}
.plugin-detail__guide {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  background: rgba(var(--v-theme-on-surface), 0.025);
}
.plugin-detail__guide-label {
  font-size: 12px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.62);
  margin-bottom: 4px;
}
.plugin-detail__guide-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: rgba(var(--v-theme-on-surface), 0.82);
  white-space: pre-line;
}
.plugin-detail__meta-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
  margin: 2px 0 0;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  background: rgba(var(--v-theme-on-surface), 0.025);
}
.plugin-detail__meta-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.plugin-detail__meta-item dt {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  line-height: 1.25;
}
.plugin-detail__meta-item dd {
  margin: 0;
  font-size: 13.5px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.4;
  word-break: break-word;
}
.plugin-detail__relation-list {
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  overflow: hidden;
}
.plugin-detail__relation-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  background: rgba(var(--v-theme-on-surface), 0.015);
}
.plugin-detail__relation-item + .plugin-detail__relation-item {
  border-top: 1px solid rgba(var(--v-border-color), 0.12);
}
.plugin-detail__relation-main {
  min-width: 0;
  flex: 1;
}
.plugin-detail__relation-title {
  font-size: 13.5px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.35;
}
.plugin-detail__relation-url {
  word-break: break-all;
}
.plugin-detail__relation-sub {
  margin-top: 2px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  line-height: 1.35;
}
.plugin-detail__footer {
  padding: 10px 18px !important;
  min-height: 48px;
  border-top: 1px solid rgba(var(--v-border-color), 0.12);
}
@media screen and (max-width: 560px) {
  .plugin-detail__topbar {
    padding: 10px 14px;
  }
  .plugin-detail__body {
    padding: 12px 14px 14px !important;
  }
  .plugin-detail__footer {
    padding: 10px 14px !important;
  }
  .plugin-detail__meta-grid {
    grid-template-columns: 1fr;
  }
}
.config-dialog-body {
  max-height: 72vh;
  overflow-y: auto;
}
/*
 * outlined 输入框的浮动标签会向上溢出约 9px（标签骑在顶部边框上），
 * 字段之间必须留出间距，否则下一字段的标签会压住上一字段的说明文字。
 */
.plugin-config-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.plugin-config-form__field {
  min-width: 0;
}
/* 开关字段自带内边距，收紧一点以和其他字段的视觉间距保持一致 */
.plugin-config-form__field > .v-input--switch {
  padding-top: 4px;
}
.plugin-error-panel {
  border: 1px solid rgba(var(--v-theme-error), 0.32);
  border-radius: 6px;
  background: rgba(var(--v-theme-error), 0.08);
  padding: 12px;
}
.plugin-error-panel-header {
  display: flex;
  align-items: center;
  gap: 8px;
  color: rgb(var(--v-theme-error));
  font-weight: 600;
  margin-bottom: 8px;
}
.plugin-error-detail {
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.5;
  max-width: 100%;
}
.plugin-error-detail.collapsed {
  display: -webkit-box;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.plugin-usage-guide {
  border: 1px solid rgba(var(--v-theme-primary), 0.24);
  border-radius: 6px;
  background: rgba(var(--v-theme-primary), 0.06);
  padding: 12px;
}
.agreement-content {
  display: block;
  -webkit-line-clamp: unset;
  -webkit-box-orient: initial;
  overflow: visible;
  text-overflow: clip;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  line-height: 1.5;
}

.plugin-list__group {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 10px 16px 6px;
  cursor: pointer;
  user-select: none;
  font-size: 0.8125rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.plugin-list__group:hover,
.plugin-list__group:focus-visible {
  color: rgb(var(--v-theme-primary));
  outline: none;
}
.plugin-list__group-title {
  letter-spacing: 0.02em;
}


@media screen and (max-width: 760px) {
  .plugin-layout {
    padding: 14px;
  }
}
</style>
