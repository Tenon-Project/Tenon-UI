<template>
  <div class="chart-container">
    <EChart :option="option" :fill="true" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption, type ChartSeriesInput } from '@/shared/charts/echarts'
import { trimWindow } from '@/shared/charts/series'
import calculate from '@/scripts/utils/calculate'
import format from '@/scripts/utils/format'

/**
 * 内存实时使用率图表。
 *
 * 曲线展示百分比，tooltip 补充真实字节数；字节缓存与图表点一一对应。
 */
const props = defineProps<{
  /** 已用内存字节数。 */
  usage: number
  /** 内存总字节数。 */
  max: number
  /** 采样时间标签。 */
  update_time: string
}>()

const { t } = useI18n()

/** 滚动窗口内保留的最大点数。 */
const MAX_POINTS = 30

const labels = ref<string[]>([])
const bytesCache = ref<number[]>([])
const seriesList = ref<ChartSeriesInput[]>([
  { label: t('node.metrics.memoryUsage'), data: [], area: true, smooth: true, lineWidth: 2, pointRadius: 0 },
])

/** 追加一个采样点并裁剪窗口。 */
function appendSample(): void {
  const nextLabels = [...labels.value, props.update_time]
  const percent = Number(calculate.calculate_percentage(props.usage, props.max))
  const nextSeries: ChartSeriesInput[] = seriesList.value.map((item, index) => ({
    ...item,
    data: index === 0 ? [...item.data, percent] : item.data,
  }))
  const trimmed = trimWindow<ChartSeriesInput>(nextLabels, nextSeries, MAX_POINTS)
  labels.value = trimmed.labels
  seriesList.value = trimmed.series
  bytesCache.value = [...bytesCache.value, props.usage].slice(-MAX_POINTS)
}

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
    showLegend: false,
    tooltipFormatter: (value, label, dataIndex) => {
      const bytes = bytesCache.value[dataIndex]
      const text = `${label}: ${value}%`
      return bytes == null ? text : `${text} (${format.formatBytes(bytes)})`
    },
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
