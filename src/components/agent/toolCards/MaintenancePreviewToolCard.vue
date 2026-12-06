<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { toolCardAction } from './toolCardActions.ts'

const props = defineProps<{ tool: Record<string, any> }>()
const emit = defineEmits<{ action: [payload: Record<string, any>] }>()
const record = computed<Record<string, any>>(() => {
  const value = props.tool.resultRecord || props.tool.result || {}
  return value.result && typeof value.result === 'object' ? value.result : value
})
const args = computed<Record<string, any>>(() => props.tool.args || {})
const nodeUuid = computed(() => String(record.value.node_uuid || args.value.node_uuid || ''))
const reclaimable = computed(() => Number(record.value.estimated_reclaimable_bytes || 0).toLocaleString())
const rows = computed(() => [
  ['类型', String(record.value.kind || args.value.kind || '-')], ['状态', String(record.value.status || '-')],
  ['预计可释放', `${reclaimable.value} B`], ['受保护项', String(record.value.protected_item_count || 0)],
  ['可选项', String(record.value.selectable_item_count || 0)],
])
function openMaintenance() { emit('action', toolCardAction(props.tool, 'open-node-maintenance', '查看并执行维护', { nodeUuid: nodeUuid.value, previewId: String(record.value.preview_id || '') })) }
</script>

<template>
  <ToolCardShell :title="$t('node.control.systemMaintenance.diskCleanup')" :name="tool.name" icon="mdi-broom" :status="tool.status === 'failed' ? 'failed' : 'completed'" :status-label="tool.status === 'failed' ? '执行失败' : '预览已创建'" :tone="tool.status === 'failed' ? 'failed' : 'read'" :risk-level="tool.riskLevel" :duration="tool.duration">
    <section class="preview-card"><div v-for="row in rows" :key="row[0]"><span>{{ row[0] }}</span><strong>{{ row[1] }}</strong></div><p v-if="record.error_message">{{ record.error_message }}</p></section>
    <template #footer><button v-if="nodeUuid" class="preview-card__button" type="button" @click="openMaintenance"><v-icon icon="mdi-open-in-new" />在维护面板选择并申请审批</button></template>
  </ToolCardShell>
</template>

<style scoped>
.preview-card { display:grid; gap:1px; margin:0 14px 12px; overflow:hidden; border-radius:8px; background:rgba(var(--v-theme-on-surface), .03); }.preview-card div { display:grid; grid-template-columns:104px 1fr; gap:8px; padding:8px 12px; font-size:12px; }.preview-card span { color:rgba(var(--v-theme-on-surface), .6); font-weight:500; }.preview-card strong { overflow-wrap:anywhere; font-weight:500; }.preview-card p { margin:0; padding:8px 12px; color:var(--agent-warning, #b45309); font-size:12px; }.preview-card__button { margin:0 14px 12px; display:inline-flex; align-items:center; gap:6px; border:0; background:transparent; color:rgb(var(--v-theme-primary)); cursor:pointer; font-size:12px; font-weight:500; }
</style>
