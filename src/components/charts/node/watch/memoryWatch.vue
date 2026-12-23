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
import { formatChartTimeLabel, parseChartTimestampMs, trimWindow } from '@/shared/charts/series'
import { useChartDarkTheme } from '@/shared/charts/theme'
import calculate from '@/scripts/utils/calculate'
import format from '@/scripts/utils/format'
import type { UsageEntry } from '@/types/api'

/**
 * 内存实时使用率图表。
 *
 * 曲线展示百分比，tooltip 补充真实字节数；字节缓存与图表点一一对应。
 */
const props = defineProps<{
  /** 已用内存字节数。 */
  usage?: number
  /** 内存总字节数。 */
  max?: number
  /** 采样时间标签。 */
  update_time?: string
  /** 预加载的近期历史记录。 */
  history?: UsageEntry[]
}>()

const { t } = useI18n()
const isDark = useChartDarkTheme()

/** 滚动窗口内保留的最大点数。 */
const MAX_POINTS = 180

const labels = ref<string[]>([])
const timestamps = ref<(number | null)[]>([])
const bytesCache = ref<(number | null)[]>([])
const seriesList = ref<ChartSeriesInput[]>([
  { label: t('node.metrics.memoryUsage'), data: [], area: true, smooth: true, lineWidth: 2, pointRadius: 0 },
])
let lastRawTimestamp = ''

function seedHistory(entries: readonly UsageEntry[]): void {
  if (!entries.length) return
  const histLabels: string[] = []
  const histTimestamps: (number | null)[] = []
  const histPercents: (number | null)[] = []
  const histBytes: (number | null)[] = []

  let latestHistMs = -Infinity
  for (const entry of entries) {
    const tsMs = parseChartTimestampMs(entry.timestamp)
    if (tsMs !== null && tsMs > latestHistMs) latestHistMs = tsMs
    histLabels.push(formatChartTimeLabel(entry.timestamp))
    histTimestamps.push(tsMs)
    const used = typeof entry.memory_used === 'number' && Number.isFinite(entry.memory_used) ? entry.memory_used : null
    const total = entry.memory_total || props.max || 0
    histBytes.push(used)
    histPercents.push(used !== null && total > 0 ? Number(calculate.calculate_percentage(used, total)) : null)
  }

  const tailIndices: number[] = []
  for (let i = 0; i < timestamps.value.length; i++) {
    const tsMs = timestamps.value[i]
    if (tsMs !== null && tsMs > latestHistMs) {
      tailIndices.push(i)
    }
  }

  const mergedLabels = [...histLabels, ...tailIndices.map(i => labels.value[i])]
  const mergedTimestamps = [...histTimestamps, ...tailIndices.map(i => timestamps.value[i])]
  const mergedBytes = [...histBytes, ...tailIndices.map(i => bytesCache.value[i] ?? null)]
  const mergedSeries: ChartSeriesInput[] = seriesList.value.map((item, index) => ({
    ...item,
    data: index === 0 ? [...histPercents, ...tailIndices.map(i => item.data[i] ?? null)] : item.data,
  }))

  const trimmed = trimWindow<ChartSeriesInput>(mergedLabels, mergedSeries, MAX_POINTS)
  labels.value = trimmed.labels
  seriesList.value = trimmed.series
  timestamps.value = mergedTimestamps.slice(-MAX_POINTS)
  bytesCache.value = mergedBytes.slice(-MAX_POINTS)
}

/** 追加一个采样点并裁剪窗口。 */
function appendSample(): void {
  if (!props.update_time) return
  const rawTs = String(props.update_time)
  if (rawTs === lastRawTimestamp) return
  const tsMs = parseChartTimestampMs(rawTs)
  const prevTs = timestamps.value.length > 0 ? timestamps.value[timestamps.value.length - 1] : null
  if (tsMs !== null && prevTs !== null && tsMs <= prevTs) {
    lastRawTimestamp = rawTs
    return
  }

  const used = typeof props.usage === 'number' && Number.isFinite(props.usage) ? props.usage : null
  const total = props.max || 0
  const percent = used !== null && total > 0 ? Number(calculate.calculate_percentage(used, total)) : null
  const nextLabels = [...labels.value, formatChartTimeLabel(rawTs)]
  const nextTimestamps = [...timestamps.value, tsMs]
  const nextSeries: ChartSeriesInput[] = seriesList.value.map((item, index) => ({
    ...item,
    data: index === 0 ? [...item.data, percent] : item.data,
  }))
  const trimmed = trimWindow<ChartSeriesInput>(nextLabels, nextSeries, MAX_POINTS)
  labels.value = trimmed.labels
  seriesList.value = trimmed.series
  timestamps.value = nextTimestamps.slice(-MAX_POINTS)
  bytesCache.value = [...bytesCache.value, used].slice(-MAX_POINTS)
  lastRawTimestamp = rawTs
}

watch(
  () => props.history,
  (entries) => {
    if (entries && entries.length > 0) {
      seedHistory(entries)
    }
  },
  { immediate: true },
)

watch(
  () => props.update_time,
  () => {
    appendSample()
  },
  { immediate: true },
)

/** 图表 option。 */
const option = computed(() =>
  buildLineOption({
    labels: labels.value,
    series: seriesList.value,
    min: 0,
    max: 100,
    animate: true,
    showLegend: false,
    tooltipFormatter: (value, label, dataIndex) => {
      const bytes = bytesCache.value[dataIndex]
      const text = `${label}: ${Number.isFinite(value) ? value : '-'}%`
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
