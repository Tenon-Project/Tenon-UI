<template>
  <section v-if="modelValue" data-test="agent-mcp-form-dialog">
    <header class="aui-settings-page-header"><h2>{{ editing ? i18nText('agent.config.mcp.edit','编辑 MCP') : i18nText('agent.config.mcp.create','新建 MCP') }}</h2></header>
    <form @submit.prevent="$emit('save')">
      <fieldset class="aui-settings-form-fields" :disabled="saving"><legend class="aui:sr-only">{{ i18nText('agent.config.mcp.title','MCP 连接') }}</legend>
        <div class="aui-settings-two-columns"><label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.name','名称') }}</span><input :value="form.display_name" name="mcp-name" required maxlength="200" data-test="agent-mcp-name-input" @input="onFormText('display_name',$event)"></label><label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.key','标识') }}</span><input :value="form.server_key" name="mcp-key" :disabled="editing" required maxlength="100" data-test="agent-mcp-key-input" autocapitalize="none" autocorrect="off" @input="onFormText('server_key',$event)"></label></div>
        <label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.transport','传输类型') }}</span><select :value="form.transport_type" name="mcp-transport" data-test="agent-mcp-transport-input" @change="onFormText('transport_type',$event)"><option v-for="transport in transportTypes" :key="transport" :value="transport">{{ transport }}</option></select></label>
        <label v-if="form.transport_type !== 'stdio'" class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.endpoint','HTTP 端点') }}</span><input :value="form.endpoint_url" name="mcp-endpoint" type="url" required pattern="https?://.*" maxlength="500" placeholder="https://example.com/mcp" data-test="agent-mcp-endpoint-input" autocapitalize="none" autocorrect="off" :spellcheck="false" @input="onFormText('endpoint_url',$event)"></label>
        <template v-else>
          <label class="aui-settings-field">
            <span>{{ i18nText('agent.config.mcp.location','运行位置') }}</span>
            <select name="mcp-location" :value="onNode ? 'node' : 'panel'" data-test="agent-mcp-location" @change="changeLocation">
              <option value="panel">{{ i18nText('agent.config.mcp.panel','面板服务器') }}</option>
              <option value="node">{{ i18nText('agent.config.mcp.node','受管节点') }}</option>
            </select>
          </label>
          <div v-if="onNode" class="aui-settings-field">
            <label for="mcp-node">{{ i18nText('agent.config.mcp.node','受管节点') }}</label>
            <input v-model="search" type="search" :placeholder="i18nText('agent.config.mcp.searchNode','搜索节点')" @keydown.enter.prevent="loadNodes(1)">
            <select id="mcp-node" required :value="form.metadata?.node_uuid || ''" data-test="agent-mcp-node" @change="selectNode">
              <option disabled value="">{{ i18nText('agent.config.mcp.selectNode','选择节点') }}</option>
              <option v-if="form.metadata?.node_uuid && !nodes.some(item => item.uuid === form.metadata?.node_uuid)" :value="form.metadata.node_uuid">{{ form.metadata.node_uuid }}</option>
              <option v-for="item in nodes" :key="item.uuid" :value="item.uuid">{{ item.name }} · {{ item.uuid }}</option>
            </select>
            <button v-if="nodeError || more" type="button" class="aui-settings-text-button" :disabled="loadingNodes" @click="loadNodes(nodeError ? 1 : page + 1)">
              {{ nodeError ? i18nText('agent.config.mcp.retryNodes','重新加载节点') : i18nText('agent.config.mcp.moreNodes','更多节点') }}
            </button>
          </div>
          <label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.command','沙箱启动命令') }}</span><input :value="stdioCommandText" name="mcp-command" required maxlength="4096" placeholder="python -u /app/server.py" data-test="agent-mcp-command-input" autocapitalize="none" autocorrect="off" :spellcheck="false" @input="onCommandText($event)"><small class="aui-settings-hint">{{ i18nText('agent.config.mcp.commandHint','在部署层固定的沙箱镜像内执行；镜像未配置时该连接不可用') }}</small></label>
        </template>
        <fieldset v-if="form.transport_type !== 'stdio'" class="aui-settings-form-fields" data-test="agent-mcp-credential">
          <legend class="aui:sr-only">{{ i18nText('agent.config.mcp.credential','访问凭据') }}</legend>
          <p v-if="editing && form.has_credential" class="aui-settings-muted" data-test="agent-mcp-credential-configured">{{ i18nText('agent.config.mcp.credentialConfigured','已配置访问凭据；留空表示保留，可替换或清除') }}</p>
          <div class="aui-settings-two-columns">
            <label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.credential','访问凭据') }}</span><input :value="form.credential_value || ''" name="mcp-credential" type="password" maxlength="4096" autocomplete="new-password" :placeholder="editing && form.has_credential ? '••••••（保留）' : i18nText('agent.config.mcp.credentialPlaceholder','Bearer Token 等')" data-test="agent-mcp-credential-input" @input="onFormText('credential_value',$event)"></label>
            <label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.credentialHeader','请求头名') }}</span><select :value="form.credential_header_name || 'Authorization'" name="mcp-credential-header" data-test="agent-mcp-credential-header-input" @change="onFormText('credential_header_name',$event)"><option value="Authorization">Authorization</option><option value="X-API-Key">X-API-Key</option><option value="api-key">api-key</option><option value="X-Auth-Token">X-Auth-Token</option><option value="X-MCP-Token">X-MCP-Token</option></select></label>
          </div>
          <div class="aui-settings-two-columns">
            <label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.credentialPrefix','请求头前缀') }}</span><select :value="form.credential_header_prefix || 'Bearer'" name="mcp-credential-prefix" data-test="agent-mcp-credential-prefix-input" @change="onFormText('credential_header_prefix',$event)"><option value="Bearer">Bearer</option><option value="Token">Token</option><option value="Basic">Basic</option><option value="">{{ i18nText('agent.config.mcp.credentialPrefixNone','（无前缀）') }}</option></select></label>
            <label class="aui-settings-toggle-row" v-if="editing && form.has_credential"><span>{{ i18nText('agent.config.mcp.clearCredential','清除凭据') }}</span><input type="checkbox" name="mcp-clear-credential" role="switch" :checked="Boolean(form.clear_credential)" data-test="agent-mcp-clear-credential-switch" @change="onClearCredentialChange($event)"></label>
          </div>
        </fieldset>
        <div class="aui-settings-section-heading"><h3>{{ i18nText('agent.config.mcp.tools','工具') }}</h3><button type="button" class="aui-settings-text-button" @click="$emit('add-tool')">{{ i18nText('agent.config.mcp.addTool','添加工具') }}</button></div>
        <p v-if="!toolRows.length" class="aui-settings-muted" data-test="agent-mcp-tools-empty">{{ i18nText('agent.config.mcp.noTools','暂无工具') }}</p>
        <fieldset v-for="(tool,index) in toolRows" :key="tool.local_id" class="aui-settings-form-fields aui-settings-tool-definition" data-test="agent-mcp-tool-row"><legend class="aui:sr-only">{{ i18nText('agent.config.mcp.tools','工具') }}</legend>
          <div class="aui-settings-two-columns"><label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.toolName','工具名') }}</span><input :value="tool.name" name="mcp-tool-name" required maxlength="100" data-test="agent-mcp-tool-name-input" @input="onToolText(index,'name',$event)"></label><label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.toolDescription','描述') }}</span><input :value="tool.description" name="mcp-tool-description" maxlength="4000" data-test="agent-mcp-tool-description-input" @input="onToolText(index,'description',$event)"></label></div>
          <label class="aui-settings-field"><span>{{ i18nText('agent.config.mcp.toolSchema','参数 Schema JSON') }}</span><textarea :value="tool.inputSchemaText" name="mcp-tool-schema" rows="5" class="aui-settings-code" data-test="agent-mcp-tool-schema-input" @input="onToolText(index,'inputSchemaText',$event)" /></label>
          <div class="aui-settings-inline-actions"><button type="button" class="aui-settings-text-button" data-test="agent-mcp-tool-delete-button" @click="$emit('remove-tool',index)">{{ i18nText('agent.config.actions.delete','删除') }}</button></div>
        </fieldset>
        <label class="aui-settings-toggle-row"><span>{{ i18nText('agent.config.common.enabled','启用') }}</span><input type="checkbox" name="mcp-enabled" role="switch" :checked="form.enabled" data-test="agent-mcp-enabled-switch" @change="onEnabledChange($event)"></label>
      </fieldset>
      <footer class="aui-settings-form-actions"><button type="button" class="aui-settings-text-button" :disabled="saving" @click="$emit('cancel')">{{ i18nText('agent.config.actions.cancel','取消') }}</button><button type="submit" class="aui-settings-primary" :disabled="saving">{{ i18nText('agent.config.actions.save','保存') }}</button></footer>
    </form>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import nodeManager from '@/shared/api/node_manager'
import { formatCommand, parseCommand } from './mcpCommand'

export interface MCPToolDraft {
  local_id: number
  name: string
  description: string
  inputSchemaText: string
}

export interface MCPServerFormModel {
  id?: number
  server_key: string
  display_name: string
  transport_type: string
  endpoint_url: string
  enabled: boolean
  metadata?: {
    tools?: unknown[]
    [key: string]: unknown
  }
  scope?: 'user' | 'global' | string
  owner_user_id?: number
  /** 后端只回是否已配置；明文永不回显，输入框仅在用户主动填写时带上。 */
  has_credential?: boolean
  credential_value?: string
  credential_header_name?: string
  credential_header_prefix?: string
  clear_credential?: boolean
}

const props = defineProps<{
  modelValue: boolean
  editing: boolean
  saving: boolean
  form: MCPServerFormModel
  toolRows: MCPToolDraft[]
  transportTypes: string[]
  i18nText: (key: string, fallback: string, params?: Record<string, unknown>) => string
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'update:form', value: MCPServerFormModel): void
  (event: 'update-tool-field', index: number, key: keyof MCPToolDraft, value: string): void
  (event: 'add-tool'): void
  (event: 'remove-tool', index: number): void
  (event: 'cancel'): void
  (event: 'save'): void
}>()

function updateVisible(value: boolean) {
  if (props.saving) return
  emit('update:modelValue', value)
}

function updateField(key: keyof MCPServerFormModel, value: unknown) {
  emit('update:form', {
    ...props.form,
    [key]: value,
  })
}

function onFormText(key: 'display_name' | 'server_key' | 'transport_type' | 'endpoint_url' | 'credential_value' | 'credential_header_name' | 'credential_header_prefix', event: Event): void {
  const target = event.target as HTMLInputElement | HTMLSelectElement | null
  updateField(key, target?.value ?? '')
}

const onNode = computed(() => props.form.transport_type === 'stdio' && typeof props.form.metadata?.node_uuid === 'string')
const search = ref('')
const nodes = ref<{uuid: string; name: string}[]>([])
const page = ref(1)
const more = ref(false)
const nodeError = ref(false)
const loadingNodes = ref(false)
let controller: AbortController | undefined

function changeLocation(event: Event) {
  const metadata = { ...props.form.metadata }
  if ((event.target as HTMLSelectElement).value === 'node') metadata.node_uuid = ''
  else delete metadata.node_uuid
  updateField('metadata', metadata)
}

function selectNode(event: Event) {
  updateField('metadata', { ...props.form.metadata, node_uuid: (event.target as HTMLSelectElement).value })
}

async function loadNodes(next: number) {
  controller?.abort()
  const { signal } = controller = new AbortController()
  loadingNodes.value = true
  nodeError.value = false
  try {
    const { data } = await nodeManager.get_base_node_list(search.value.trim(), next, 30, { signal })
    if (signal.aborted) return
    const list = data.list || []
    nodes.value = next === 1 ? list : [...nodes.value, ...list]
    page.value = next
    more.value = next < data.maxPage
  } catch {
    if (!signal.aborted) nodeError.value = true
  } finally {
    if (!signal.aborted) loadingNodes.value = false
  }
}

watch([onNode, search], ([enabled], previous, cleanup) => {
  controller?.abort()
  if (!enabled) return
  if (!previous?.[0]) {
    void loadNodes(1)
    return
  }
  const timer = setTimeout(() => void loadNodes(1), 250)
  cleanup(() => clearTimeout(timer))
}, { immediate: true })
onBeforeUnmount(() => controller?.abort())

const stdioCommandText = ref(formatCommand(props.form.metadata?.command))

function onCommandText(event: Event): void {
  const target = event.target as HTMLInputElement
  stdioCommandText.value = target.value
  const parts = parseCommand(target.value)
  target.setCustomValidity(parts ? '' : props.i18nText('agent.config.mcp.invalidCommand', '请检查命令、引号和空参数'))
  emit('update:form', {
    ...props.form,
    metadata: { ...(props.form.metadata || {}), command: parts ?? [] },
  })
}

function onClearCredentialChange(event: Event): void {
  const target = event.target as HTMLInputElement | null
  updateField('clear_credential', Boolean(target?.checked))
}

function onToolText(index: number, key: keyof MCPToolDraft, event: Event): void {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement | null
  emit('update-tool-field', index, key, target?.value ?? '')
}

function onEnabledChange(event: Event): void {
  const target = event.target as HTMLInputElement | null
  updateField('enabled', Boolean(target?.checked))
}
</script>
