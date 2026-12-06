<template>
  <div class="chart-container">
    <EChart v-if="hasHostData" :option="option" :fill="true" />
    <ScreenEmptyState
      v-else
      class="host-empty-state"
      icon="mdi-server-off"
      :title="$t('screen.charts.empty.noHostData')"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import EChart from '@/shared/charts/EChart.vue'
import { buildDoughnutOption } from '@/shared/charts/echarts'
import { SCREEN_AXIS_LABEL_COLOR } from '@/shared/charts/palette'
import ScreenEmptyState from '@/components/screen/ScreenEmptyState.vue'

/**
 * 大屏节点状态分布环形图。
 *
 * 三个状态固定顺序与配色，中心显示节点总数；全零时显示空态而不是空环。
 */
const props = defineProps<{
  /** 按「正常 / 告警 / 离线」顺序的节点数。 */
  data: number[]
}>()

const { t } = useI18n()

/** 状态配色：正常、告警、离线。 */
const STATUS_COLORS = ['#00B0FF', '#FFC107', '#EF5350']

/** 归一化后的三状态计数。 */
const chartData = computed(() => {
  const values = Array.isArray(props.data) ? props.data : []
  return [0, 1, 2].map(index => Math.max(Number(values[index]) || 0, 0))
})

/** 是否至少有一个非零状态。 */
const hasHostData = computed(() => chartData.value.some(value => value > 0))

/** 节点总数。 */
const totalCount = computed(() => chartData.value.reduce((sum, value) => sum + value, 0))

/** 图表 option。 */
const option = computed(() => {
  const labels = [
    t('screen.charts.status.normal'),
    t('screen.charts.status.warning'),
    t('screen.charts.status.offline'),
  ]
  return buildDoughnutOption(
    labels.map((name, index) => ({
      name,
      value: chartData.value[index],
      color: STATUS_COLORS[index],
    })),
    {
      showLegend: true,
      legendColor: SCREEN_AXIS_LABEL_COLOR,
      radius: ['45%', '72%'],
      centerLabel: String(totalCount.value),
      centerSubLabel: t('screen.charts.status.total'),
    },
  )
})
</script>

<style scoped>
.chart-container {
  position: relative;
  width: 100%;
  height: 100%;
  flex: 1;
  min-height: 0;
}

.host-empty-state {
  position: absolute;
  inset: 0;
}
</style>
