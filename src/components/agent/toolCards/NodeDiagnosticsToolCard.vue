<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { jsonPreview } from './toolCardUtils.ts'
import { toolCardAction } from './toolCardActions.ts'

const props = defineProps<{ tool: Record<string, any> }>()
const emit = defineEmits<{ action: [payload: Record<string, any>] }>()
const record = computed<Record<string, any>>(() => {
  const value = props.tool.resultRecord || props.tool.result || {}
  return value.result && typeof value.result === 'object' ? value.result : value
})
const args = computed<Record<string, any>>(() => props.tool.args || {})
const nodeUuid = computed(() => String(record.value.node_uuid || args.value.node_uuid || ''))
const isNetwork = computed(() => 'run_id' in record.value || String(props.tool.name).includes('network'))
const identifier = computed(() => String(isNetwork.value ? record.value.run_id || '-' : record.value.job_id || '-'))
const rows = computed(() => isNetwork.value
  ? [['类型', String(record.value.kind || '-')], ['目标', String(record.value.target || '-')], ['状态', String(record.value.status || '-')], ['任务', identifier.value]]
  : [['模板', String(record.value.template || '-')], ['状态', String(record.value.status || '-')], ['任务', identifier.value], ['制品大小', `${Number(record.value.size_bytes || 0)} B`]])
const detail = computed(() => record.value.error_message || (isNetwork.value && Object.keys(record.value.result || {}).length ? jsonPreview(record.value.result, 900) : ''))
function openMaintenance() { emit('action', toolCardAction(props.tool, 'open-node-maintenance', '打开诊断面板', { nodeUuid: nodeUuid.value })) }
</script>

<template>
  <ToolCardShell title="节点诊断" :name="tool.name" icon="mdi-stethoscope" :status="tool.status === 'failed' ? 'failed' : 'completed'" :status-label="tool.status === 'failed' ? '执行失败' : '已完成'" :tone="tool.status === 'failed' ? 'failed' : (tool.riskLevel || 'read')" :risk-level="tool.riskLevel" :duration="tool.duration">
    <section class="diagnostics-card"><div v-for="row in rows" :key="row[0]"><span>{{ row[0] }}</span><strong>{{ row[1] }}</strong></div><pre v-if="detail"><code>{{ detail }}</code></pre></section>
    <template #footer><button v-if="nodeUuid" class="diagnostics-card__button" type="button" @click="openMaintenance"><v-icon icon="mdi-open-in-new" />打开诊断面板</button></template>
  </ToolCardShell>
</template>

<style scoped>
.diagnostics-card { display:grid; gap:10px; margin:0 14px 12px; }.diagnostics-card > div { overflow:hidden; border-radius:8px; background:rgba(var(--v-theme-on-surface), .03); }.diagnostics-card > div div { display:grid; grid-template-columns:96px 1fr; gap:8px; padding:8px 12px; font-size:12px; border-bottom:1px solid rgba(var(--v-border-color), .14); }.diagnostics-card > div div:last-child { border-bottom:0; }.diagnostics-card span { color:rgba(var(--v-theme-on-surface), .6); font-weight:500; }.diagnostics-card strong { overflow-wrap:anywhere; font-weight:500; }.diagnostics-card pre { max-height:180px; overflow:auto; margin:0; padding:10px 12px; border-radius:8px; background:rgba(var(--v-theme-on-surface), .05); font-size:12px; white-space:pre-wrap; }.diagnostics-card__button { margin:0 14px 12px; display:inline-flex; align-items:center; gap:6px; border:0; background:transparent; color:rgb(var(--v-theme-primary)); cursor:pointer; font-size:12px; font-weight:500; }
</style>
