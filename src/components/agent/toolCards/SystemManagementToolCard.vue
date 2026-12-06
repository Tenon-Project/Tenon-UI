<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { jsonPreview, pickValue } from './toolCardUtils.ts'
import { toolCardAction } from './toolCardActions.ts'

const props = defineProps<{ tool: Record<string, any> }>()
const emit = defineEmits<{ action: [payload: Record<string, any>] }>()
const invocation = computed<Record<string, any>>(() => {
  const args = props.tool.args || {}
  return args.arguments && typeof args.arguments === 'object' ? args.arguments : args
})
const operationId = computed(() => String(invocation.value.operation_id || props.tool.args?.operation_id || props.tool.metadata?.operation_id || ''))
const result = computed<Record<string, any>>(() => {
  const record = props.tool.resultRecord || {}
  const payload = record.result && typeof record.result === 'object' ? record.result : record
  return (payload.result && typeof payload.result === 'object' ? payload.result : payload) || {}
})
const nodeUuid = computed(() => String(pickValue(invocation.value, ['node_uuid'], pickValue(result.value, ['node_uuid'], ''))))
const isCapability = computed(() => operationId.value === 'get_node_system_management_capabilities')
const status = computed(() => String(result.value.status || props.tool.status || 'completed'))
const isFailure = computed(() => props.tool.status === 'failed' || Boolean(result.value.error_code || props.tool.error))
const rows = computed(() => isCapability.value ? [
  ['平台', result.value.platform || '-'], ['服务后端', result.value.service_backend || '未检测'], ['防火墙后端', result.value.firewall_backend || '未检测'],
] : [
  ['任务', result.value.operation_id || '-'], ['领域', result.value.domain || '-'], ['操作', result.value.operation || '-'], ['状态', status.value],
])
const detail = computed(() => isCapability.value ? `服务：${(result.value.service_operations || []).join('、') || '无'}\n防火墙：${(result.value.firewall_capabilities || []).join('、') || '无'}\n${(result.value.reasons || []).join('；')}` : (result.value.error_message || props.tool.error || jsonPreview(result.value, 900)))
function emitAction(type: string, label: string, data: Record<string, unknown>) { emit('action', toolCardAction(props.tool, type, label, data)) }
</script>

<template>
  <ToolCardShell :title="isCapability ? '节点服务与防火墙能力' : '节点系统管理操作'" :name="tool.name" icon="mdi-shield-edit-outline" :status="isFailure ? 'failed' : 'completed'" :status-label="isFailure ? '执行失败' : '已完成'" :tone="isFailure ? 'failed' : (isCapability ? 'read' : 'write')" :risk-level="tool.riskLevel" :duration="tool.duration">
    <section class="system-management-card">
      <div class="system-management-card__rows"><div v-for="row in rows" :key="row[0]"><span>{{ row[0] }}</span><strong>{{ row[1] }}</strong></div></div>
      <pre v-if="detail" class="system-management-card__detail"><code>{{ detail }}</code></pre>
    </section>
    <template #footer><div class="system-management-card__actions"><button v-if="nodeUuid" type="button" @click="emitAction('open-node-control', '打开节点控制', { nodeUuid })"><v-icon icon="mdi-open-in-new"/>打开节点控制</button><button v-if="detail" type="button" @click="emitAction('copy', '复制结果', { text: detail })"><v-icon icon="mdi-content-copy"/>复制结果</button></div></template>
  </ToolCardShell>
</template>

<style scoped>
.system-management-card { display: grid; gap: 10px; padding: 0 14px 12px; }
.system-management-card__rows { overflow: hidden; border-radius: 8px; background: rgba(var(--v-theme-on-surface), .03); }
.system-management-card__rows div { display: grid; grid-template-columns: minmax(96px, .28fr) 1fr; gap: 8px; min-height: 32px; align-items: center; padding: 6px 12px; font-size: 12px; border-bottom: 1px solid rgba(var(--v-border-color), .14); }
.system-management-card__rows div:last-child { border-bottom: 0; }.system-management-card__rows span { color: rgba(var(--v-theme-on-surface), .6); font-weight: 500; }.system-management-card__rows strong { overflow-wrap: anywhere; font-weight: 500; }
.system-management-card__detail { max-height: 220px; overflow: auto; margin: 0; padding: 10px 12px; border-radius: 8px; background: rgba(var(--v-theme-on-surface), .05); white-space: pre-wrap; font-size: 12px; }.system-management-card__actions { display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap; }.system-management-card__actions button { display:inline-flex; align-items:center; gap:6px; min-height:28px; padding:0 10px; border:1px solid rgba(var(--v-border-color), .16); border-radius:6px; background:transparent; color:inherit; font-size:12px; font-weight:500; cursor:pointer; }
</style>
