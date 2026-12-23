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
import format from '@/scripts/utils/format'
import type { UsageEntry } from '@/types/api'

/**
 * 磁盘 IO 实时速率图表。
 *
 * 读取与写入两条面积叠加；滚轮可横向缩放查看窗口内细节。
 */
const props = defineProps<{
  /** 速率对象：`read` 与 `write`。 */
  usage_data?: Record<string, number>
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
const seriesList = ref<ChartSeriesInput[]>([
  { label: t('node.control.performance.labels.write'), data: [], area: true, smooth: true, pointRadius: 0 },
  { label: t('node.control.performance.labels.read'), data: [], area: true, smooth: true, pointRadius: 0 },
])
let lastRawTimestamp = ''

/** 序列索引到数据字段的映射（0=写入，1=读取）。 */
const SERIES_FIELDS = ['write', 'read'] as const

function seedHistory(entries: readonly UsageEntry[]): void {
  if (!entries.length) return
  const histLabels: string[] = []
  const histTimestamps: (number | null)[] = []
  const histWrite: number[] = []
  const histRead: number[] = []

  let latestHistMs = -Infinity
  for (const entry of entries) {
    const tsMs = parseChartTimestampMs(entry.timestamp)
    if (tsMs !== null && tsMs > latestHistMs) latestHistMs = tsMs
    histLabels.push(formatChartTimeLabel(entry.timestamp))
    histTimestamps.push(tsMs)
    histWrite.push(entry.disk_io_write_bytes ?? 0)
    histRead.push(entry.disk_io_read_bytes ?? 0)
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
  const histBySeries = [histWrite, histRead]
  const mergedSeries = seriesList.value.map((item, index) => ({
    ...item,
    data: [...histBySeries[index], ...tailIndices.map(i => item.data[i] ?? 0)],
  }))

  const trimmed = trimWindow(mergedLabels, mergedSeries, MAX_POINTS)
  labels.value = trimmed.labels
  seriesList.value = trimmed.series
  timestamps.value = mergedTimestamps.slice(-MAX_POINTS)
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

  const nextLabels = [...labels.value, formatChartTimeLabel(rawTs)]
  const nextTimestamps = [...timestamps.value, tsMs]
  const nextSeries = seriesList.value.map((item, index) => ({
    ...item,
    data: [...item.data, props.usage_data?.[SERIES_FIELDS[index]] ?? 0],
  }))
  const trimmed = trimWindow(nextLabels, nextSeries, MAX_POINTS)
  labels.value = trimmed.labels
  seriesList.value = trimmed.series
  timestamps.value = nextTimestamps.slice(-MAX_POINTS)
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
    animate: true,
    enableZoom: true,
    showLegend: true,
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
