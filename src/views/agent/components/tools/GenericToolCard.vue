<template>
  <ToolCardShell :title="tool.title" :name="tool.name" :icon="tool.icon" :status="tool.status" :status-label="statusLabel" :tone="tool.tone" :risk-level="tool.riskLevel" :duration="tool.duration" class="agent-generic-card">

    <div v-if="tool.error" class="agent-generic-card__error">
      <v-icon icon="mdi-alert-outline" />
      <div>
        <strong>{{ t('agent.workspace.toolStatus.failed') }}</strong>
        <span>{{ tool.error }}</span>
      </div>
    </div>

    <div v-else class="agent-generic-card__body">
      <div v-for="item in detailItems" :key="item.label" class="agent-generic-card__detail">
        <span>{{ item.label }}</span>
        <strong>{{ item.value }}</strong>
      </div>
      <pre v-if="preview"><code>{{ preview }}</code></pre>
    </div>

    <template v-if="tool.summary" #footer>{{ tool.summary }}</template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatValue, jsonPreview } from './toolCardUtils.ts'
import type { ToolCardData } from './toolCardUtils.ts'
import ToolCardShell from '@/components/agent/toolCards/ToolCardShell.vue'

const props = defineProps<{ tool: ToolCardData }>()
const { t } = useI18n()
/** 卡片状态文案按当前语言解析；工具卡片单元只提供 i18n 键。 */
const statusLabel = computed(() => t(String(props.tool.statusLabel || 'agent.workspace.toolStatus.completed')))
const entries = computed(() => {
  const source = Object.keys(props.tool.args).length ? props.tool.args : props.tool.resultRecord
  return Object.entries(source).slice(0, 6)
})
const detailItems = computed(() => entries.value.map(([label, value]) => ({
  label,
  value: formatValue(value, {
    yes: t('agent.workspace.toolStatus.yes'),
    no: t('agent.workspace.toolStatus.no'),
    itemCount: (count: number) => t('agent.workspace.toolStatus.itemCount', { count }),
  }),
})))
const preview = computed(() => detailItems.value.length ? '' : jsonPreview(props.tool.result || props.tool.resultRecord))
</script>

<style scoped>
.agent-generic-card__body { display:grid; gap:8px; padding:12px 14px; }
.agent-generic-card__detail { display:grid; grid-template-columns:minmax(72px,1fr) minmax(0,2fr); gap:12px; font-size:12px; }
.agent-generic-card__detail > span { color:var(--aui-muted-foreground,var(--agent-muted)); overflow-wrap:anywhere; }
.agent-generic-card__detail strong { min-width:0; font-size:12px; font-weight:500; overflow-wrap:anywhere; }
.agent-generic-card__body pre { max-height:320px; overflow:auto; margin:0; padding:10px; border-radius:9px; background:var(--aui-muted,var(--agent-panel)); font:11px/1.6 ui-monospace,monospace; white-space:pre-wrap; overflow-wrap:anywhere; }
.agent-generic-card__error { display:flex; gap:8px; padding:12px 14px; color:var(--aui-destructive,var(--agent-error)); font-size:12px; }
.agent-generic-card__error > div { display:flex; min-width:0; flex-direction:column; gap:4px; overflow-wrap:anywhere; }
</style>
