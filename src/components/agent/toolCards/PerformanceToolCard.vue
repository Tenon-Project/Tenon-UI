<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-performance-card" :class="{ 'is-running': model.running }">
      <template v-if="model.running">
        <div class="agent-performance-card__request">
          <div
            v-for="row in model.requestRows"
            :key="row.key"
            class="agent-performance-card__request-row"
          >
            <span class="agent-performance-card__request-icon">
              <v-icon :icon="row.icon" />
            </span>
            <span class="agent-performance-card__request-label">{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>

        <div class="agent-performance-card__progress" aria-label="性能指标查询进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <div class="agent-performance-card__running-text">{{ model.runningText }}</div>
      </template>

      <template v-else>
        <div class="agent-performance-card__chart-panel">
          <div class="agent-performance-card__controls">
            <span>{{ model.metricLabel }} <v-icon icon="mdi-chevron-down" /></span>
            <span>{{ model.timeRangeLabel }} <v-icon icon="mdi-chevron-down" /></span>
          </div>

          <div class="agent-performance-card__chart-body">
            <EChart
              v-if="model.points.length"
              :option="chartOption"
              height="160px"
            />
            <div v-else class="agent-performance-card__plot-empty">暂无趋势数据</div>
          </div>
        </div>

        <div class="agent-performance-card__stats">
          <div v-for="stat in model.stats" :key="stat.key">
            <span>{{ stat.label }}</span>
            <strong>{{ stat.value }}</strong>
          </div>
        </div>
      </template>
    </div>

    <template v-if="!model.running" #footer>
      <span class="agent-performance-card__footer" :class="`is-${model.summaryTone}`">
        <v-icon icon="mdi-database-outline" />
        {{ model.summary || model.sourceLabel }}
      </span>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import EChart from '@/shared/charts/EChart.vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildPerformanceCardModel } from './performanceCard.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const model = computed(() => buildPerformanceCardModel(props.tool))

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
.agent-performance-card {
  display: grid;
  gap: 12px;
  padding: 0 14px 14px;
}

.agent-performance-card.is-running {
  gap: 0;
  padding-bottom: 14px;
}

.agent-performance-card__request {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-performance-card__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.34fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-performance-card__request-row + .agent-performance-card__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-performance-card__request-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--agent-accent);
}

.agent-performance-card__request-icon :deep(.v-icon) {
  font-size: 17px;
}

.agent-performance-card__request-label {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-performance-card__request-row strong {
  min-width: 0;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-performance-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-performance-card__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-performance-card__running-text {
  margin-top: 10px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-performance-card__chart-panel {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 10px 12px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-performance-card__controls {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.agent-performance-card__controls span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
  padding: 4px 10px;
  border-radius: 6px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 11px;
  font-weight: 500;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.agent-performance-card__chart-body {
  display: block;
  min-width: 0;
}

.agent-performance-card__plot-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 160px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
}

.agent-performance-card__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.agent-performance-card__stats div {
  display: grid;
  place-items: center;
  gap: 4px;
  padding: 10px 8px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-performance-card__stats span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 11px;
  font-weight: 500;
}

.agent-performance-card__stats strong {
  color: #3b82f6;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0;
}

.agent-performance-card__footer {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-performance-card__footer :deep(.v-icon) {
  color: #3b82f6;
  font-size: 15px;
}

.agent-performance-card__footer.is-failed {
  color: var(--agent-error, #ef4444);
}

.agent-performance-card__footer.is-failed :deep(.v-icon) {
  color: var(--agent-error, #ef4444);
}

@container (max-width: 540px) {
  .agent-performance-card {
    gap: 12px;
    padding: 0 14px 14px;
  }

  .agent-performance-card.is-running {
    gap: 0;
    padding-bottom: 12px;
  }

  .agent-performance-card__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-performance-card__request-icon :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-performance-card__request-label {
    font-size: 11px;
  }

  .agent-performance-card__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-performance-card__running-text {
    margin-top: 8px;
    font-size: 11px;
  }

  .agent-performance-card__chart-panel {
    padding: 10px;
  }

  .agent-performance-card__controls {
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  .agent-performance-card__stats {
    grid-template-columns: 1fr;
    gap: 6px;
  }

  .agent-performance-card__stats strong {
    font-size: 16px;
  }
}
</style>
