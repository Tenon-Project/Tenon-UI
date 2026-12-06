<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import EChart from '@/shared/charts/EChart.vue'
import { buildDoughnutOption } from '@/shared/charts/echarts'
import { themeColorToRgba, useChartThemeColors } from '@/shared/charts/theme'

const COLORS = [
  '#2F80ED', '#20A7A5', '#FFA510', '#8A62D3', '#D64545',
  '#4A90A4', '#62748A', '#D06B9A', '#4D78CC', '#5D9B62',
]

export default defineComponent({
  name: 'DistributionChart',
  components: { EChart },
  props: {
    dashboardLayout: { type: Object, required: true },
    dashboardModule: { type: Object, required: true },
    dashboardData: { type: Object, default: () => ({}) },
  },
  setup() {
    // 订阅主题：深浅色切换时图表的中心文字颜色需要跟着重算。
    const themeColors = useChartThemeColors()
    return { themeColors }
  },
  computed: {
    items() {
      return this.dashboardData?.items || []
    },
    summary() {
      return this.dashboardData?.summary || {}
    },
    total() {
      return this.summary.total || this.items.reduce((sum, i) => sum + (i.count || 0), 0)
    },
    isArchitecture() {
      return this.dashboardModule?.moduleType === 'builtin.arch_distribution'
    },
    chartItems() {
      const palette = this.isArchitecture ? ['#28BDB4', '#287DF1'] : COLORS
      return this.items.map((item, index) => ({
        ...item,
        percent: this.total > 0 ? ((item.count || 0) / this.total * 100) : 0,
        color: palette[index % palette.length],
      }))
    },
    /**
     * 环形图 option：中心显示节点总数，分类色与右侧明细保持一致。
     *
     * @returns {Record<string, unknown>} ECharts option。
     */
    doughnutOption() {
      return buildDoughnutOption(
        this.chartItems
          .filter(item => Number(item.count) > 0)
          .map(item => ({ name: item.name, value: Number(item.count) || 0, color: item.color })),
        {
          centerLabel: String(this.total),
          centerSubLabel: '节点总数',
          centerLabelColor: this.chartTextColor,
          centerSubLabelColor: this.chartMutedTextColor,
          centerLabelSize: this.isArchitecture ? 15 : 20,
          centerSubLabelSize: this.isArchitecture ? 8 : 10,
          showLegend: false,
          radius: ['58%', '78%'],
          colors: COLORS,
        },
      )
    },
    /** 中心主文案颜色，跟随宿主深浅色主题。 */
    chartTextColor() {
      return themeColorToRgba(this.themeColors['on-surface'], 1)
    },
    /** 中心副文案颜色，主观感弱于主文案。 */
    chartMutedTextColor() {
      return themeColorToRgba(this.themeColors['on-surface'], 0.62)
    },
  },
})
</script>

<template>
  <div class="distribution-chart dashboard-module-body" :class="{ 'distribution-chart--architecture': isArchitecture }">
    <template v-if="isArchitecture">
      <div class="architecture-distribution">
        <div class="architecture-distribution__hero">
          <div class="dashboard-module-kpis architecture-distribution__kpis" style="--dashboard-kpi-columns: 2">
            <div class="dashboard-module-kpi dashboard-module-kpi--primary">
              <span class="dashboard-module-kpi__label">纳管节点总数</span>
              <strong class="dashboard-module-kpi__value">{{ total }}</strong>
            </div>
            <div class="dashboard-module-kpi dashboard-module-kpi--info">
              <span class="dashboard-module-kpi__label">架构类型</span>
              <strong class="dashboard-module-kpi__value">{{ chartItems.length }}</strong>
            </div>
          </div>
          <div v-if="chartItems.length > 0" class="distribution-chart__ring architecture-distribution__ring">
            <EChart :option="doughnutOption" fill />
          </div>
        </div>
        <div v-if="chartItems.length === 0" class="dashboard-module-empty">
          <v-icon icon="mdi-chip" size="22" />
          <span>暂无架构统计数据</span>
        </div>
        <div v-else class="architecture-distribution__list">
          <div v-for="item in chartItems" :key="item.name" class="architecture-distribution__row">
            <div class="architecture-distribution__head">
              <strong :title="item.name">
                <i class="architecture-distribution__dot" :style="{ background: item.color }" />
                {{ item.name }}
              </strong>
              <span>{{ item.count }} 台</span>
              <em :style="{ color: item.color }">{{ item.percent.toFixed(1) }}%</em>
            </div>
            <div class="dashboard-module-progress">
              <span :style="{ '--dashboard-progress': `${item.percent}%`, '--dashboard-progress-color': item.color }" />
            </div>
          </div>
        </div>
      </div>
    </template>
    <template v-else>
    <div class="distribution-chart__ring">
      <EChart :option="doughnutOption" fill />
    </div>

    <div class="distribution-chart__legend">
      <div
        v-for="item in chartItems"
        :key="item.name"
        class="legend-item"
      >
        <span class="legend-item__dot" :style="{ background: item.color }" />
        <span class="legend-item__name" :title="item.name">{{ item.name }}</span>
        <span class="legend-item__count">{{ item.count }}</span>
        <span class="legend-item__percent">{{ item.percent.toFixed(1) }}%</span>
        <span class="legend-item__bar"><i :style="{ width: `${item.percent}%`, background: item.color }" /></span>
      </div>
      <div v-if="items.length === 0" class="dashboard-module-empty">
        暂无分布数据
      </div>
    </div>
    </template>
  </div>
</template>

<style scoped>
.distribution-chart {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 18px;
}

.distribution-chart__ring {
  position: relative;
  width: 140px;
  height: 140px;
  flex-shrink: 0;
}

.distribution-chart__legend {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 100%;
  overflow-y: auto;
}

.legend-item {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) auto 46px;
  align-items: center;
  gap: 6px 8px;
  min-height: 44px;
  box-sizing: border-box;
  padding: 5px 6px;
  border-radius: 8px;
  font-size: 13px;
}

.legend-item:hover {
  background: rgba(var(--v-theme-surface-variant), 0.2);
}

.legend-item__bar {
  grid-column: 2 / -1;
  height: 4px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.legend-item__bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
}

.legend-item__dot {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  flex-shrink: 0;
}

.legend-item__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.legend-item__count {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
  flex-shrink: 0;
}

.legend-item__percent {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
  width: 46px;
  text-align: right;
}

.distribution-chart--architecture {
  align-items: stretch;
}

.architecture-distribution {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  height: 100%;
}

.architecture-distribution__hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
}

.architecture-distribution__kpis {
  flex: 1 1 auto;
  border-bottom: 0;
  padding-bottom: 0;
}

.architecture-distribution__ring {
  width: 88px;
  height: 88px;
}

.architecture-distribution__dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 999px;
  vertical-align: middle;
}

.architecture-distribution__list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.architecture-distribution__row {
  display: grid;
  gap: 6px;
  padding: 8px 4px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.architecture-distribution__row:last-child {
  border-bottom: 0;
}

.architecture-distribution__head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 52px;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.architecture-distribution__head strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.architecture-distribution__head span {
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.architecture-distribution__head em {
  font-size: 13.5px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  text-align: right;
}

.architecture-distribution .dashboard-module-progress {
  height: 6px;
  border-radius: 3px;
}

@container (max-width: 330px) {
  .distribution-chart:not(.distribution-chart--architecture) {
    align-items: stretch;
    flex-direction: column;
  }

  .distribution-chart__ring {
    width: 92px;
    height: 92px;
    margin: 0 auto;
    gap: 8px;
  }
}

.architecture-distribution__kpis .dashboard-module-kpi {
  padding: 8px 10px;
}

.architecture-distribution__kpis .dashboard-module-kpi__label {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  line-height: 1.25;
}
</style>
