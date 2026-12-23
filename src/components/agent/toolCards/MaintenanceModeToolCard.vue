<script setup lang="ts">
import { computed } from 'vue'
import { displayBrowserDateTime } from '@/shared/time/datetime'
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
const status = computed(() => String(record.value.status || props.tool.status || 'completed'))
const rows = computed(() => [
  ['状态', status.value], ['策略', String(record.value.task_strategy || '-')],
  ['排空', String(record.value.drain_status || '-')], ['到期', displayBrowserDateTime(record.value.expires_at, '-')],
])
function openMaintenance() { emit('action', toolCardAction(props.tool, 'open-node-maintenance', '打开节点维护', { nodeUuid: nodeUuid.value })) }
</script>

<template>
  <ToolCardShell title="节点维护模式" :name="tool.name" icon="mdi-wrench-clock" :status="tool.status === 'failed' ? 'failed' : 'completed'" :status-label="tool.status === 'failed' ? '执行失败' : '已完成'" :tone="tool.status === 'failed' ? 'failed' : 'write'" :risk-level="tool.riskLevel" :duration="tool.duration">
    <section class="mode-card"><div v-for="row in rows" :key="row[0]"><span>{{ row[0] }}</span><strong>{{ row[1] }}</strong></div><p v-if="record.reason">{{ record.reason }}</p></section>
    <template #footer><button v-if="nodeUuid" class="mode-card__button" type="button" @click="openMaintenance"><v-icon icon="mdi-open-in-new" />打开维护面板</button></template>
  </ToolCardShell>
</template>

<style scoped>
.mode-card { display:grid; gap:1px; margin:0 14px 12px; overflow:hidden; border-radius:8px; background:rgba(var(--v-theme-on-surface), .03); }.mode-card div { display:grid; grid-template-columns:96px 1fr; gap:8px; padding:8px 12px; font-size:12px; }.mode-card span { color:rgba(var(--v-theme-on-surface), .6); font-weight:500; }.mode-card strong { overflow-wrap:anywhere; font-weight:500; }.mode-card p { margin:0; padding:8px 12px; color:rgba(var(--v-theme-on-surface), .7); font-size:12px; }.mode-card__button { margin:0 14px 12px; display:inline-flex; align-items:center; gap:6px; border:0; background:transparent; color:rgb(var(--v-theme-primary)); cursor:pointer; font-size:12px; font-weight:500; }
</style>
