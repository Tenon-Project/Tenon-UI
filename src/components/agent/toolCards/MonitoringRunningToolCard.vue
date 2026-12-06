<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-monitor-running" :class="{ 'is-result': !model.running }">
      <template v-if="model.running">
        <div class="agent-monitor-running__params">
          <div v-for="row in model.rows" :key="row.label" class="agent-monitor-running__row">
            <v-icon :icon="row.icon" />
            <span>{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <div class="agent-monitor-running__progress">
          <i />
        </div>
        <p>{{ model.progressLabel }}</p>
      </template>

      <template v-else>
        <div class="agent-monitor-running__meta">
          <div class="agent-monitor-running__node">
            <v-icon icon="mdi-server-network" />
            <span>节点</span>
            <strong>{{ model.nodeLabel }}</strong>
          </div>
          <div class="agent-monitor-running__chips">
            <span>{{ model.metricLabel }}</span>
            <span>{{ model.rangeLabel }}</span>
            <span>{{ model.aggregationLabel }}</span>
          </div>
        </div>

        <div class="agent-monitor-running__chart">
          <div class="agent-monitor-running__chart-body">
            <EChart
              v-if="model.points.length"
              :option="chartOption"
              height="160px"
            />
            <div v-else class="agent-monitor-running__plot-empty">暂无趋势数据</div>
          </div>
        </div>

        <div class="agent-monitor-running__stats">
          <div v-for="stat in model.stats" :key="stat.key">
            <span>{{ stat.label }}</span>
            <strong>{{ stat.value }}</strong>
          </div>
        </div>

        <div class="agent-monitor-running__source" :class="`is-${model.summaryTone}`">
          <v-icon :icon="model.summaryTone === 'failed' ? 'mdi-alert-circle-outline' : 'mdi-layers-outline'" />
          {{ model.summary || model.sourceLabel }}
        </div>
      </template>
    </div>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import EChart from '@/shared/charts/EChart.vue'
import ToolCardShell from './ToolCardShell.vue'
type ToolCardData = Record<string, any>
import { buildMonitoringRunningCardModel } from './monitoringRunningCard.ts'

const props = defineProps<{ tool: ToolCardData }>()
const model = computed(() => buildMonitoringRunningCardModel(props.tool))

/** 紧凑面积图 option：卡片内嵌，关闭轴标签与图例以节省空间。 */
const chartOption = computed(() => ({
  animation: false,
  aria: { enabled: true },
  grid: { top: 8, right: 8, bottom: 4, left: 4, containLabel: false },
  tooltip: {
    trigger: 'axis',
    confine: true,
    formatter: (params: Array<{ axisValueLabel?: string; value?: number }>) => {
      const items = Array.isArray(params) ? params : [params]
      if (items.length === 0) return ''
      const first = items[0]
      return `${first?.axisValueLabel || ''}<br/>${Number(first?.value ?? 0)}%`
    },
  },
  legend: { show: false },
  xAxis: {
    type: 'category',
    data: model.value.points.map(point => point.label),
    show: false,
    boundaryGap: false,
  },
  yAxis: { type: 'value', min: 0, max: 100, show: false },
  series: [{
    type: 'line',
    name: model.value.metricLabel,
    smooth: true,
    showSymbol: true,
    symbolSize: 5,
    lineStyle: { width: 2, color: '#3b82f6' },
    itemStyle: { color: '#3b82f6' },
    areaStyle: { color: 'rgba(59, 130, 246, 0.28)' },
    data: model.value.points.map(point => point.value),
  }],
}))
</script>

<style scoped>
.agent-monitor-running {
  display: grid;
  gap: 12px;
  min-width: 0;
  padding: 0 14px 14px;
}

.agent-monitor-running.is-result {
  gap: 10px;
}

.agent-monitor-running__params {
  display: grid;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-monitor-running__row {
  display: grid;
  grid-template-columns: 20px minmax(92px, 0.24fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  min-height: 36px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-monitor-running__row:last-child {
  border-bottom: 0;
}

.agent-monitor-running__row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 16px;
}

.agent-monitor-running__params span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
}

.agent-monitor-running__params strong {
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
}

.agent-monitor-running__progress {
  min-width: 0;
  height: 3px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-monitor-running__progress i {
  display: block;
  width: 60%;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
  animation: agent-monitor-progress 1.3s ease-in-out infinite alternate;
}

.agent-monitor-running p {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  line-height: 1.5;
}

.agent-monitor-running__meta {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  min-width: 0;
  padding-top: 2px;
}

.agent-monitor-running__node {
  display: grid;
  grid-template-columns: 20px auto minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
}

.agent-monitor-running__node :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-monitor-running__node strong {
  min-width: 0;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-monitor-running__chips {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  min-width: 0;
}

.agent-monitor-running__chips span {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 11px;
  font-weight: 500;
  background: rgba(var(--v-theme-on-surface), 0.05);
  white-space: nowrap;
}

.agent-monitor-running__chart {
  min-width: 0;
  padding: 10px 12px 8px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-monitor-running__chart-body {
  display: block;
  min-width: 0;
}

.agent-monitor-running__plot-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 160px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
}

.agent-monitor-running__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.agent-monitor-running__stats div,
.agent-monitor-running__source {
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-monitor-running__stats div {
  display: grid;
  place-items: center;
  gap: 4px;
  padding: 10px 8px;
}

.agent-monitor-running__stats span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 11px;
  font-weight: 500;
}

.agent-monitor-running__stats strong {
  color: #3b82f6;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0;
}

.agent-monitor-running__source {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 8px 12px;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-monitor-running__source :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 16px;
}

.agent-monitor-running__source.is-failed,
.agent-monitor-running__source.is-failed :deep(.v-icon) {
  color: var(--agent-error, #ef4444);
}

@keyframes agent-monitor-progress {
  from { transform: translateX(-20%); }
  to { transform: translateX(85%); }
}

@media (prefers-reduced-motion: reduce) {
  .agent-monitor-running__progress i {
    animation: none;
    width: 100%;
  }
}

@container (max-width: 520px) {
  .agent-monitor-running {
    padding: 0 12px 12px;
    gap: 10px;
  }

  .agent-monitor-running__row {
    grid-template-columns: 18px minmax(0, 1fr);
    gap: 6px 10px;
    min-height: auto;
    overflow: hidden;
    padding-block: 8px;
    padding-inline: 10px;
  }

  .agent-monitor-running__row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-monitor-running__params strong {
    display: block;
    grid-column: 2;
    max-width: 100%;
    white-space: normal;
    font-size: 12px;
    word-break: break-all;
  }

  .agent-monitor-running__meta {
    grid-template-columns: 1fr;
  }

  .agent-monitor-running__node {
    grid-template-columns: 18px auto minmax(0, 1fr);
    gap: 8px;
    font-size: 11px;
  }

  .agent-monitor-running__node :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-monitor-running__node strong {
    font-size: 12px;
  }

  .agent-monitor-running__chips {
    justify-content: flex-start;
    flex-wrap: wrap;
    gap: 6px;
  }

  .agent-monitor-running__chart {
    padding: 10px;
  }

  .agent-monitor-running__stats {
    grid-template-columns: 1fr;
    gap: 6px;
  }

  .agent-monitor-running__stats strong {
    font-size: 16px;
  }

  .agent-monitor-running__source {
    padding: 8px 10px;
    font-size: 11px;
  }
}
</style>
