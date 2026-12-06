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
 * 内存历史使用率图表。
 *
 * 展示的是百分比曲线，tooltip 额外给出真实字节数，方便判断绝对占用。
 */
const props = defineProps<{
  /** 数据序列。 */
  datasets: ChartDataset[]
  /** 每个时间点的已用内存字节数，与 labels 一一对应。 */
  source_data: (number | undefined)[]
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
    max: 100,
    enableSampling: true,
    enableZoom: true,
    showLegend: false,
    tooltipFormatter: (value, label, dataIndex) => {
      const bytes = props.source_data[dataIndex]
      const text = `${label}: ${Number.isFinite(value) ? value.toFixed(1) : '-'}%`
      return bytes == null ? text : `${text} (${format.formatBytes(bytes)})`
    },
    valueFormatter: value => `${value}%`,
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
