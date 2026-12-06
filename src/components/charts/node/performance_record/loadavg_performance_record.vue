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
 * 系统负载历史图表。
 *
 * 三条负载曲线按处理器数归一化为百分比，与其他利用率指标同尺度可比。
 */
const props = defineProps<{
  /** 数据序列：1/5/15 分钟负载。 */
  datasets: ChartDataset[]
  /** 横轴时间标签。 */
  labels: string[]
}>()

const isDark = useChartDarkTheme()

/** 是否为空数据。 */
const isEmpty = computed(() => props.datasets.length === 0 || props.labels.length === 0)

/** 转成图表层要求的序列形状。 */
const series = computed<ChartSeriesInput[]>(() =>
  props.datasets.map((dataset, index) => ({
    label: dataset.label,
    data: dataset.data,
    // 只有最短周期的曲线填充面积，避免三层面积互相遮挡。
    area: index === 0,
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
    areaTopAlpha: 0.2,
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
