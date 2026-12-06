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
import type { ChartDataset } from '@/types/api'

/**
 * 加速器历史利用率图表。
 *
 * 每张卡的利用率为一条面积曲线，显存占用系列默认在图例中关闭：
 * 两者量级差异大，同时展开会把利用率压扁。
 */
const props = defineProps<{
  /** 数据序列：交替排列的利用率与显存占用。 */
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
    hidden: dataset.hidden,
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
    showLegend: series.value.length > 1,
    areaTopAlpha: 0.18,
    areaBottomAlpha: 0.02,
    tooltipFormatter: (value, label) => `${label}: ${Number.isFinite(value) ? value.toFixed(1) : '-'}%`,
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
