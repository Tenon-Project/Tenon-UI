<template>
  <div class="chart-container">
    <EChart :option="option" :fill="true" :empty="isEmpty" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption, type ChartSeriesInput } from '@/shared/charts/echarts'
import { supportsTimeAxis } from '@/shared/charts/series'
import { useChartDarkTheme } from '@/shared/charts/theme'
import format from '@/scripts/utils/format'
import type { ChartDataset } from '@/types/api'

/**
 * 网络吞吐历史图表。
 *
 * 发送与接收两条面积叠加，单位统一为字节自适应显示。
 */
const props = defineProps<{
  /** 数据序列：发送与接收。 */
  datasets: ChartDataset[]
  /** 横轴时间标签。 */
  labels: string[]
}>()

const isDark = useChartDarkTheme()

/** 是否为空数据。 */
const isEmpty = computed(() => props.datasets.length === 0 || props.labels.length === 0)

/** 转成图表层要求的序列形状。 */
const series = computed<ChartSeriesInput[]>(() =>
  props.datasets.map(dataset => ({
    label: dataset.label,
    data: dataset.data,
    area: true,
    smooth: true,
    pointRadius: 0,
  })),
)

/** 图表 option。 */
const option = computed(() =>
  buildLineOption({
    labels: props.labels,
    series: series.value,
    xAxisType: supportsTimeAxis(props.labels) ? 'time' : 'category',
    min: 0,
    enableSampling: true,
    enableZoom: true,
    showLegend: series.value.length > 1,
    areaTopAlpha: 0.2,
    areaBottomAlpha: 0.02,
    tooltipFormatter: (value, label) => `${label}: ${format.formatBytes(value)}`,
    valueFormatter: value => format.formatBytes(value),
  }, isDark.value),
)
</script>

<style scoped>
.chart-container {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
</style>
