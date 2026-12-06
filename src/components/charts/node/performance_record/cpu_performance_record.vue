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
 * CPU 历史利用率图表。
 *
 * 总利用率用面积图层突出整体水位，各核心以细线叠加并默认在图例中关闭，
 * 需要排查单核瓶颈时再按需开启。
 */
const props = defineProps<{
  /** 数据序列：首项为总利用率，其余为各核心。 */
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
    // 总利用率填充面积，各核心只描线以免遮挡。
    area: index === 0,
    hidden: dataset.hidden,
    smooth: true,
    lineWidth: index === 0 ? 2 : 1,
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
