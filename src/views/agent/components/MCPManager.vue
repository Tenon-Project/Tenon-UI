<template>
  <section class="aui-settings-panel" data-test="mcp-manager">
    <template v-if="!formOpen">
      <header class="aui-settings-page-header"><h2>{{ t('agent.config.mcp.title') }}</h2></header>
      <div v-if="canManageGlobal" class="aui-settings-toolbar"><label class="aui-settings-scope"><span class="aui:sr-only">{{ t('agent.settings.scope') }}</span><select v-model="activeScope" name="mcp-scope" :disabled="loading || saving"><option value="user">{{ t('agent.settings.userScope') }}</option><option value="global">{{ t('agent.settings.systemScope') }}</option></select></label></div>
      <div class="aui-settings-list-actions"><span>{{ t('agent.settings.configuredCount',{count:servers.length}) }}</span><button type="button" class="aui-icon-button" :disabled="loading || saving" :aria-label="t('agent.config.actions.refresh')" @click="fetchServers"><i class="mdi mdi-refresh" aria-hidden="true" /></button><button type="button" class="aui-settings-text-button" :disabled="loading || saving || installSaving" @click="installOpen = true">{{ t('agent.config.actions.install', '从来源安装') }}</button><button type="button" class="aui-settings-primary" :disabled="loading || saving" @click="openCreate">{{ t('agent.config.actions.create') }}</button></div>
      <p v-if="loading" role="status" class="aui-settings-muted">{{ t('agent.config.common.loading') }}</p>
      <p v-else-if="!servers.length" class="aui-settings-empty text-center">
        <StateIllustration name="no-integrations" :width="140" class="mb-3" />
        {{ t('agent.config.mcp.emptyTitle') }}
      </p>
      <div v-else class="aui-settings-resource-list">
        <article v-for="server in servers" :key="server.id || server.server_key" class="aui-settings-resource-row">
          <div class="aui-settings-resource-main"><strong>{{ server.display_name || server.server_key }}</strong><span class="aui-settings-resource-description" :title="server.endpoint_url">{{ server.endpoint_url }}</span><span class="aui-settings-resource-meta"><span>{{ t('agent.settings.toolCount',{count:declaredTools(server).length}) }}</span><span>{{ t(server.enabled ? 'agent.config.common.enabled' : 'agent.config.common.disabled') }}</span></span></div>
          <div class="aui-settings-resource-actions"><button v-if="server.enabled && canEditServer(server)" type="button" class="aui-settings-text-button" data-test="discover-tools" :disabled="saving || Boolean(discovery)" @click="discover(server)">{{ t(discovery?.server.id === server.id ? 'agent.config.mcp.discovering' : 'agent.config.mcp.discover') }}</button><button type="button" class="aui-settings-text-button" :disabled="saving || !canEditServer(server)" @click="openEdit(server)">{{ t('agent.config.actions.edit') }}</button><button type="button" class="aui-settings-text-button" :disabled="saving || !canEditServer(server)" @click="requestDelete(server)">{{ t('agent.config.actions.delete') }}</button></div>
        </article>
      </div>
    </template>
    <MCPFormDialog v-if="formOpen" v-model="formOpen" :editing="Boolean(editingId)" :saving="saving" :form="form" :i18n-text="i18nText" :tool-rows="toolRows" :transport-types="transportTypes" @update-tool-field="updateToolRowField" @add-tool="addToolRow()" @remove-tool="removeToolRow" @update:form="updateForm" @cancel="closeFormDialog" @save="saveServer" />
    <AgentDangerConfirmDialog v-model="deleteOpen" :title="t('agent.config.mcp.deleteTitle')" :text="t('agent.config.mcp.deleteText',{name:pendingDelete?.display_name || pendingDelete?.server_key || ''})" :cancel-text="t('agent.config.actions.cancel')" :confirm-text="t('agent.config.actions.delete')" :loading="saving" @cancel="closeDeleteDialog" @confirm="deleteServer" />
    <AgentExtensionInstallDialog v-model="installOpen" :api-base="apiBase" kind="mcp" :saving="installSaving" @update:saving="installSaving = $event" @installed="fetchServers" />
  </section>
</template>

<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { onMounted,onBeforeUnmount,ref,watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PollingClient } from '@/shared/polling'
import notify from '@/scripts/utils/message'
import {
  deleteAgentMcpServer,
  discoverMcpTools,
  readMcpDiscovery,
  type McpDiscovery,
  listAgentMcpServers,
  saveAgentMcpServer,
} from '../services/agentConfigApi.ts'
import AgentDangerConfirmDialog from './AgentDangerConfirmDialog.vue'
import AgentExtensionInstallDialog from './AgentExtensionInstallDialog.vue'
import MCPFormDialog, { type MCPServerFormModel, type MCPToolDraft } from './MCPFormDialog.vue'

interface Props {
  apiBase: string
  canManageGlobal?: boolean
}

interface MCPToolRecord {
  name: string
  description?: string
  input_schema?: Record<string, unknown>
  inputSchema?: Record<string, unknown>
}

interface MCPServerRecord extends MCPServerFormModel {
  id?: number
  server_key: string
  display_name: string
  transport_type: string
  endpoint_url: string
  enabled: boolean
  metadata?: {
    tools?: MCPToolRecord[]
    [key: string]: unknown
  }
  scope?: 'user' | 'global' | string
  owner_user_id?: number
  /** 乐观锁版本；更新与删除都必须回传。 */
  version?: number
}

const props = withDefaults(defineProps<Props>(), {
  canManageGlobal: false,
})
const { t } = useI18n()
const emit=defineEmits<{dirty:[value:boolean];busy:[value:boolean]}>()

const servers = ref<MCPServerRecord[]>([])
const loading = ref(false)
const saving = ref(false)
const formOpen = ref(false)
const deleteOpen = ref(false)
const editingId = ref<number | null>(null)
// 乐观锁版本：更新与删除都必须回传，否则后端直接 400。
const editingVersion = ref<number>(1)
const pendingDelete = ref<MCPServerRecord | null>(null)
const transportTypes = ['http', 'stdio']
const toolRows = ref<MCPToolDraft[]>([])
const nextToolRowId = ref(1)
const activeScope = ref<'user' | 'global'>('user')
const installOpen = ref(false)
const installSaving = ref(false)
let creationKey=''
let listGeneration=0
let disposed=false
const message = ref<{ text: string; type: 'success' | 'error' | 'info' }>({ text: '', type: 'info' })
watch(message,({text,type})=>{if(!text) return;if(type==='success') void notify.showSuccess(null,text);else if(type==='error') void notify.showError(null,text);else void notify.showInfo(null,text)})
const form = ref<MCPServerRecord>({
  server_key: '',
  display_name: '',
  transport_type: 'http',
  endpoint_url: '',
  enabled: true,
  metadata: { tools: [] },
})

// 管理页优先保证可读；插件 i18n 未合并时使用中文兜底，避免展示 agent.* key。
function i18nText(key: string, fallback: string, params?: Record<string, unknown>) {
  const translated = t(key, params || {})
  const value = typeof translated === 'string' ? translated : String(translated ?? '')
  const text = value && value !== key ? value : fallback
  if (!params) return text
  return Object.entries(params).reduce(
    (result, [name, paramValue]) => result.replace(new RegExp(`\\{${name}\\}`, 'g'), String(paramValue ?? '')),
    text,
  )
}

function declaredTools(server: MCPServerRecord) {
  const tools = server.metadata?.tools
  return Array.isArray(tools)
    ? tools.filter((tool): tool is MCPToolRecord => Boolean(tool && typeof tool.name === 'string' && tool.name.trim()))
    : []
}

function scopeLabel(scope?: string) {
  return scope === 'global'
    ? i18nText('agent.config.common.global', '全局')
    : i18nText('agent.config.common.personal', '我的')
}

function canEditServer(server: MCPServerRecord) {
  return server.scope==='user' || props.canManageGlobal
}

function addToolRow(tool: Partial<MCPToolDraft> = {}) {
  toolRows.value.push({
    local_id: nextToolRowId.value,
    name: tool.name || '',
    description: tool.description || '',
    inputSchemaText: tool.inputSchemaText || '{}',
  })
  nextToolRowId.value += 1
}

function removeToolRow(index: number) {
  toolRows.value.splice(index, 1)
}

function updateToolRowField(index: number, key: keyof MCPToolDraft, value: string) {
  const current = toolRows.value[index]
  if (!current) return
  toolRows.value.splice(index, 1, {
    ...current,
    [key]: value,
  })
}

function parseToolSchema(value: string) {
  const text = String(value || '').trim()
  if (!text) return {}
  const schemaError = () => new Error(i18nText('agent.config.mcp.toolSchemaInvalid', '参数 Schema 必须是 JSON 对象'))
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw schemaError()
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw schemaError()
  }
  return parsed as Record<string, unknown>
}

function buildTools() {
  return toolRows.value
    .filter((item) => String(item.name || '').trim())
    .map((item) => ({
      name: String(item.name || '').trim(),
      description: String(item.description || '').trim(),
      input_schema: parseToolSchema(item.inputSchemaText),
    }))
}

function resetForm() {
  creationKey=crypto.randomUUID()
  editingId.value = null
  toolRows.value = []
  form.value = {
    server_key: '',
    display_name: '',
    transport_type: 'http',
    endpoint_url: '',
    enabled: true,
    metadata: { tools: [] },
    scope: activeScope.value,
  }
}

function openCreate() {
  stopDiscovery()
  resetForm()
  formOpen.value = true
}

const discovery = ref<{server: MCPServerRecord; job?: string} | null>(null)

function stopDiscovery() {
  discoveryPoll.stop()
  discovery.value = null
}

function previewDiscovery(result: McpDiscovery) {
  const current = discovery.value
  if (!current) return
  if (result.status === 'queued' || result.status === 'running') {
    current.job = result.job_id
    return
  }
  stopDiscovery()
  if (result.status !== 'succeeded') {
    message.value = { type: 'error', text: t('agent.config.mcp.discoveryFailed') }
    return
  }
  if (!result.tools.length) {
    message.value = { type: 'info', text: t('agent.config.mcp.discoveryEmpty') }
    return
  }
  openEdit(current.server)
  toolRows.value = []
  for (const tool of result.tools) addToolRow({
    name: tool.name, description: tool.description, inputSchemaText: JSON.stringify(tool.input_schema, null, 2),
  })
}

const discoveryPoll = new PollingClient(async signal => {
  const current = discovery.value
  if (!current?.job || !current.server.id) return
  try {
    const result = await readMcpDiscovery(props.apiBase, current.server.id, current.job, signal, t('agent.config.mcp.discoveryFailed'))
    if (!signal.aborted && discovery.value === current) previewDiscovery(result)
  } catch (error) {
    if (signal.aborted || discovery.value !== current) return
    if (!navigator.onLine) throw error
    stopDiscovery()
    message.value = { type: 'error', text: t('agent.config.mcp.discoveryFailed') }
  }
}, { interval: 3000, maxInterval: 30000, enabled: () => !document.hidden })

async function discover(server: MCPServerRecord) {
  if (!server.id || discovery.value || !canEditServer(server)) return
  discovery.value = { server }
  const current = discovery.value
  try {
    const result = await discoverMcpTools(props.apiBase, server.id, server.version || 1, t('agent.config.mcp.discoveryFailed'))
    if (discovery.value !== current) return
    previewDiscovery(result)
    if (discovery.value) discoveryPoll.start(true)
  } catch {
    if (discovery.value !== current) return
    stopDiscovery()
    message.value = { type: 'error', text: t('agent.config.mcp.discoveryFailed') }
  }
}

function openEdit(server: MCPServerRecord) {
  stopDiscovery()
  editingId.value = server.id || null
  editingVersion.value = Number(server.version || 1)
  const tools = declaredTools(server).map((tool) => ({
    name: tool.name || '',
    description: tool.description || '',
    inputSchemaText: JSON.stringify(tool.input_schema || tool.inputSchema || {}, null, 2),
  }))
  toolRows.value = []
  tools.forEach((tool) => addToolRow(tool))
  form.value = {
    server_key: server.server_key || '',
    display_name: server.display_name || '',
    transport_type: server.transport_type || 'http',
    endpoint_url: server.endpoint_url || '',
    enabled: Boolean(server.enabled),
    metadata: server.metadata || { tools: [] },
    scope: server.scope || activeScope.value,
    has_credential: Boolean(server.has_credential),
    credential_value: '',
    credential_header_name: 'Authorization',
    credential_header_prefix: 'Bearer',
    clear_credential: false,
  }
  formOpen.value = true
}

function closeFormDialog() {
  if (saving.value) return
  formOpen.value = false
}

function updateForm(nextForm: MCPServerFormModel) {
  form.value = {
    ...form.value,
    ...nextForm,
  } as MCPServerRecord
}

function payloadForSave() {
  const payload: Record<string, unknown> = {
    scope:activeScope.value,
    display_name: form.value.display_name,
    transport_type: form.value.transport_type || 'http',
    ...(form.value.transport_type === 'stdio' ? {} : { endpoint_url: form.value.endpoint_url }),
    enabled: form.value.enabled,
    metadata: {
      tools: buildTools(),
      ...(form.value.transport_type === 'stdio' && typeof form.value.metadata?.node_uuid === 'string'
        ? { node_uuid: form.value.metadata.node_uuid } : {}),
      ...(form.value.transport_type === 'stdio' && Array.isArray(form.value.metadata?.command) ? { command: form.value.metadata.command } : {}),
    },
  }
  if (!editingId.value) {
    payload.server_key = form.value.server_key
    payload.idempotency_key=creationKey
  } else {
    // 更新必须带乐观锁版本，否则后端直接 400。
    payload.expected_version = editingVersion.value
    // 凭据三态：填写即替换、显式清除即删除、都不传即保留原值。
    if (form.value.clear_credential) {
      payload.clear_credential = true
    } else if (form.value.credential_value && form.value.credential_value.trim()) {
      payload.credential = {
        value: form.value.credential_value,
        header_name: form.value.credential_header_name || 'Authorization',
        header_prefix: form.value.credential_header_prefix ?? 'Bearer',
      }
    }
  }
  if (!editingId.value && form.value.credential_value && form.value.credential_value.trim()) {
    payload.credential = {
      value: form.value.credential_value,
      header_name: form.value.credential_header_name || 'Authorization',
      header_prefix: form.value.credential_header_prefix ?? 'Bearer',
    }
  }
  if (form.value.transport_type === 'stdio') {
    delete payload.credential
    if (form.value.has_credential) payload.clear_credential = true
  }
  return payload
}

async function fetchServers() {
  stopDiscovery()
  const generation=++listGeneration
  loading.value = true
  try {
    const rows = await listAgentMcpServers(
      props.apiBase,
      activeScope.value,
      i18nText('agent.config.mcp.loadFailed', '外部工具加载失败'),
    )
    if(!disposed && generation===listGeneration) servers.value=rows
  } catch (error) {
    if(disposed || generation!==listGeneration) return
    console.error('Failed to fetch MCP servers:', error)
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.mcp.loadFailed', '外部工具加载失败'), type: 'error' }
  } finally {
    if(!disposed && generation===listGeneration) loading.value = false
  }
}

async function saveServer() {
  // 防重入：表单的 submit 与保存按钮都会触发本函数，双击也会，
  // 没有这道闸门就会发出重复的写入请求。
  if (saving.value || activeScope.value==='global' && !props.canManageGlobal) return
  saving.value = true
  try {
    await saveAgentMcpServer(
      props.apiBase,
      editingId.value,
      payloadForSave(),
      i18nText('agent.config.mcp.saveFailed', '外部工具保存失败'),
    )
    formOpen.value = false
    message.value = { text: i18nText('agent.config.mcp.saved', '外部工具已保存'), type: 'success' }
    await fetchServers()
  } catch (error) {
    console.error('Failed to save MCP server:', error)
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.mcp.saveFailed', '外部工具保存失败'), type: 'error' }
  } finally {
    saving.value = false
  }
}

function requestDelete(server: MCPServerRecord) {
  stopDiscovery()
  pendingDelete.value = server
  deleteOpen.value = true
}

function closeDeleteDialog() {
  deleteOpen.value = false
  pendingDelete.value = null
}

async function deleteServer() {
  if (!pendingDelete.value?.id) return
  saving.value = true
  try {
    await deleteAgentMcpServer(
      props.apiBase,
      pendingDelete.value.id,
      Number(pendingDelete.value.version || 1),
      i18nText('agent.config.mcp.deleteFailed', '外部工具删除失败'),
    )
    deleteOpen.value = false
    pendingDelete.value = null
    message.value = { text: i18nText('agent.config.mcp.deleted', '外部工具已删除'), type: 'success' }
    await fetchServers()
  } catch (error) {
    console.error('Failed to delete MCP server:', error)
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.mcp.deleteFailed', '外部工具删除失败'), type: 'error' }
  } finally {
    saving.value = false
  }
}

const baseline=ref('')
watch(formOpen,open=>{if(open) baseline.value=JSON.stringify([form.value,toolRows.value])},{flush:'sync'})
watch(()=>formOpen.value && JSON.stringify([form.value,toolRows.value])!==baseline.value,value=>emit('dirty',value))
watch(saving,value=>emit('busy',value))
watch(activeScope,()=>{stopDiscovery();servers.value=[];void fetchServers()})
watch(()=>props.canManageGlobal,allowed=>{if(!allowed) activeScope.value='user'})
onBeforeUnmount(()=>{stopDiscovery();disposed=true;listGeneration++;emit('dirty',false);emit('busy',false)})
onMounted(fetchServers)
</script>
