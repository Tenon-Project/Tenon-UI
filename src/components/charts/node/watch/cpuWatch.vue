<template>
  <div class="chart-container">
    <EChart :option="option" :fill="true" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption, type ChartSeriesInput } from '@/shared/charts/echarts'
import { trimWindow } from '@/shared/charts/series'

/**
 * CPU 实时利用率图表。
 *
 * 秒级刷新下不显示数据点、不做动画：点符号与补间动画只会造成闪烁噪点。
 * 总利用率填充面积，各核心细线默认在图例中关闭。
 */
const props = defineProps<{
  /** 处理器核心数。 */
  cpu_core_number: number
  /** 总利用率。 */
  cpu_usage: number
  /** 各核心利用率。 */
  cpu_core_usage_data: Record<string, number>
  /** 采样时间标签。 */
  update_time: string
}>()

/** 滚动窗口内保留的最大点数。 */
const MAX_POINTS = 30

const labels = ref<string[]>([])
const seriesList = ref<ChartSeriesInput[]>([])

/** 按核心索引补齐缺失的核心序列。 */
function ensureCoreSeries(): void {
  if (seriesList.value.length > 1) return
  const coreKeys = Object.keys(props.cpu_core_usage_data || {})
  const count = props.cpu_core_number || coreKeys.length
  if (count === 0) return
  for (let index = 1; index < count; index++) {
    seriesList.value.push({
      label: `CPU ${index}`,
      data: [],
      area: false,
      hidden: true,
      smooth: true,
      lineWidth: 1,
      pointRadius: 0,
    })
  }
}

/** 追加一个采样点并裁剪窗口。 */
function appendSample(): void {
  ensureCoreSeries()
  const nextLabels = [...labels.value, props.update_time]
  const nextSeries = seriesList.value.map((item, index) => ({
    ...item,
    data: index === 0
      ? [...item.data, props.cpu_usage]
      : [...item.data, props.cpu_core_usage_data?.[String(index)] ?? null],
  }))
  const trimmed = trimWindow(nextLabels, nextSeries, MAX_POINTS)
  labels.value = trimmed.labels
  seriesList.value = trimmed.series
}

seriesList.value = [{ label: 'CPU', data: [], area: true, smooth: true, lineWidth: 2, pointRadius: 0 }]

watch(() => props.update_time, () => {
  appendSample()
})

/** 图表 option。 */
const option = computed(() =>
  buildLineOption({
    labels: labels.value,
    series: seriesList.value,
    min: 0,
    max: 100,
    showLegend: seriesList.value.length > 1,
    tooltipFormatter: (value, label) => `${label}: ${value}%`,
    valueFormatter: value => `${value}%`,
  }),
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
