<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import EChart from '@/shared/charts/EChart.vue'
import { buildComboOption } from '@/shared/charts/echarts'
import AppAnimatedNumber from '@/components/common/AppAnimatedNumber.vue'

export default defineComponent({
  name: 'ClusterTaskTrend',
  components: { EChart, AppAnimatedNumber },
  props: {
    dashboardLayout: { type: Object, required: true },
    dashboardModule: { type: Object, required: true },
    dashboardData: { type: Object, default: () => ({}) },
  },
  computed: {
    summary() {
      return this.dashboardData?.summary || {}
    },
    trend() {
      return Array.isArray(this.dashboardData?.trend) ? this.dashboardData.trend : []
    },
    totalRuns() {
      return this.summary.total_runs || 0
    },
    totalOk() {
      return this.summary.total_ok || 0
    },
    totalFail() {
      return this.summary.total_fail || 0
    },
    /**
     * 双轴组合图 option：左轴为成功/失败数量，右轴为平均耗时秒数。
     *
     * 数量与时长的量纲不同，分轴才不会把耗时曲线压平。
     *
     * @returns {Record<string, unknown>} ECharts option。
     */
    comboOption() {
      return buildComboOption({
        labels: this.trend.map(item => this.dateLabel(item.date)),
        bars: [
          { label: '成功', data: this.trend.map(item => Number(item.ok || 0)) },
          { label: '失败', data: this.trend.map(item => Number(item.fail || 0)) },
        ],
        lines: [{
          label: '平均耗时',
          data: this.trend.map(item => Math.round((Number(item.avg_duration_ms || 0) / 1000) * 10) / 10),
          valueFormatter: value => `${value}s`,
        }],
        leftName: '次数',
        rightName: '耗时',
      })
    },
  },
  methods: {
    /**
     * 日期标签压缩成 MM/DD。
     *
     * @param value 原始日期字符串。
     * @returns 展示文案。
     */
    dateLabel(value) {
      const text = String(value || '')
      return (text.length >= 5 ? text.slice(5) : text).replace('-', '/')
    },
  },
})
</script>

<template>
  <div class="cluster-task-trend dashboard-module-body">
    <div class="dashboard-module-kpis" style="--dashboard-kpi-columns: 3">
      <div class="dashboard-module-kpi dashboard-module-kpi--primary">
        <span class="dashboard-module-kpi__label">总执行</span>
        <strong class="dashboard-module-kpi__value"><AppAnimatedNumber :value="totalRuns" /></strong>
      </div>
      <div class="dashboard-module-kpi dashboard-module-kpi--success">
        <span class="dashboard-module-kpi__label">成功</span>
        <strong class="dashboard-module-kpi__value"><AppAnimatedNumber :value="totalOk" /></strong>
      </div>
      <div class="dashboard-module-kpi dashboard-module-kpi--error">
        <span class="dashboard-module-kpi__label">失败</span>
        <strong class="dashboard-module-kpi__value"><AppAnimatedNumber :value="totalFail" /></strong>
      </div>
    </div>

    <div v-if="trend.length" class="cluster-task-trend__chart">
      <EChart :option="comboOption" fill />
    </div>
    <div v-else class="dashboard-module-empty">暂无执行趋势</div>
  </div>
</template>

<style scoped>
.cluster-task-trend {
  gap: 10px;
}

.cluster-task-trend__chart {
  display: flex;
  flex: 1 1 auto;
  min-height: 110px;
  padding: 6px 4px 0;
  overflow: hidden;
}

@container (max-width: 340px) {
  .cluster-task-trend .dashboard-module-kpis {
    flex-basis: 72px;
    padding: 10px 0;
  }

  .cluster-task-trend .dashboard-module-kpi__label {
    font-size: 12px;
  }

  .cluster-task-trend .dashboard-module-kpi__value {
    margin-top: 5px;
    font-size: 22px;
  }
}
</style>
