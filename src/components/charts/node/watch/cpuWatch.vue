<template>
  <div class="chart-container">
    <EChart :option="option" :fill="true" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption, type ChartSeriesInput } from '@/shared/charts/echarts'
import { formatChartTimeLabel, parseChartTimestampMs, trimWindow } from '@/shared/charts/series'
import { useChartDarkTheme } from '@/shared/charts/theme'
import type { UsageEntry } from '@/types/api'

/**
 * CPU 实时利用率图表。
 *
 * 支持预加载近期历史采样并在后续实时采样中平滑追加；
 * 总利用率填充面积，各核心细线默认在图例中关闭。
 */
const props = defineProps<{
  /** 处理器核心数。 */
  cpu_core_number?: number
  /** 总利用率。 */
  cpu_usage?: number
  /** 各核心利用率（数组或以核心索引为键的对象）。 */
  cpu_core_usage_data?: Record<string, number> | number[]
  /** 采样时间标签。 */
  update_time?: string
  /** 预加载的近期历史记录。 */
  history?: UsageEntry[]
}>()

/** 滚动窗口内保留的最大点数（可容纳 15 分钟近期历史与实时增量）。 */
const MAX_POINTS = 180

const isDark = useChartDarkTheme()
const labels = ref<string[]>([])
const timestamps = ref<(number | null)[]>([])
const seriesList = ref<ChartSeriesInput[]>([
  { label: 'CPU', data: [], area: true, smooth: true, lineWidth: 2, pointRadius: 0 },
])
let lastRawTimestamp = ''

/** 从实时核心数据中读取指定核心索引的利用率。 */
function readLiveCoreUsage(coreIndex: number): number | null {
  const source = props.cpu_core_usage_data
  if (!source) return null
  if (Array.isArray(source)) {
    const val = source[coreIndex]
    return typeof val === 'number' && Number.isFinite(val) ? val : null
  }
  const direct = source[String(coreIndex)]
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct
  return null
}

/** 按核心数补齐缺失的核心序列，并用 null 填充已有历史点以保持长度一致。 */
function ensureCoreSeries(explicitCount = 0): void {
  const existingCoreCount = Math.max(0, seriesList.value.length - 1)
  const liveKeys = props.cpu_core_usage_data
    ? (Array.isArray(props.cpu_core_usage_data)
      ? props.cpu_core_usage_data.length
      : Object.keys(props.cpu_core_usage_data).length)
    : 0
  const count = Math.max(existingCoreCount, props.cpu_core_number || 0, liveKeys, explicitCount)
  if (count <= existingCoreCount) return
  const padLen = labels.value.length
  const next = [...seriesList.value]
  for (let coreIndex = existingCoreCount; coreIndex < count; coreIndex++) {
    next.push({
      label: `CPU ${coreIndex}`,
      data: new Array<null>(padLen).fill(null),
      area: false,
      hidden: true,
      smooth: true,
      lineWidth: 1,
      pointRadius: 0,
    })
  }
  seriesList.value = next
}

/** 从近期历史数据回填序列，并与已到达的更新实时点按时间戳合并去重。 */
function seedHistory(entries: readonly UsageEntry[]): void {
  if (!entries.length) return
  const maxCoreFromHistory = entries.reduce((acc, entry) => Math.max(acc, entry.cpu_cores_usage?.length || 0), 0)
  ensureCoreSeries(maxCoreFromHistory)
  const coreCount = Math.max(0, seriesList.value.length - 1)

  const histLabels: string[] = []
  const histTimestamps: (number | null)[] = []
  const histData: (number | null)[][] = Array.from({ length: coreCount + 1 }, () => [])

  let latestHistMs = -Infinity
  for (const entry of entries) {
    const tsMs = parseChartTimestampMs(entry.timestamp)
    if (tsMs !== null && tsMs > latestHistMs) latestHistMs = tsMs
    histLabels.push(formatChartTimeLabel(entry.timestamp))
    histTimestamps.push(tsMs)
    histData[0].push(typeof entry.cpu_usage === 'number' && Number.isFinite(entry.cpu_usage) ? entry.cpu_usage : null)
    const cores = entry.cpu_cores_usage || []
    for (let i = 0; i < coreCount; i++) {
      const coreVal = cores[i]?.usage
      histData[i + 1].push(typeof coreVal === 'number' && Number.isFinite(coreVal) ? coreVal : null)
    }
  }

  // 保留在历史接口返回前已经收到且时间严格晚于历史末点的实时采样。
  const tailIndices: number[] = []
  for (let i = 0; i < timestamps.value.length; i++) {
    const tsMs = timestamps.value[i]
    if (tsMs !== null && tsMs > latestHistMs) {
      tailIndices.push(i)
    }
  }

  const mergedLabels = [...histLabels, ...tailIndices.map(i => labels.value[i])]
  const mergedTimestamps = [...histTimestamps, ...tailIndices.map(i => timestamps.value[i])]
  const mergedSeries: ChartSeriesInput[] = seriesList.value.map((item, sIdx) => ({
    ...item,
    data: [...histData[sIdx], ...tailIndices.map(i => item.data[i] ?? null)],
  }))

  const trimmed = trimWindow(mergedLabels, mergedSeries, MAX_POINTS)
  labels.value = trimmed.labels
  seriesList.value = trimmed.series
  timestamps.value = mergedTimestamps.slice(-MAX_POINTS)
}

/** 追加一个实时采样点并裁剪窗口。 */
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

  ensureCoreSeries()
  const formattedLabel = formatChartTimeLabel(rawTs)
  const nextLabels = [...labels.value, formattedLabel]
  const nextTimestamps = [...timestamps.value, tsMs]
  const nextSeries = seriesList.value.map((item, index) => ({
    ...item,
    data: index === 0
      ? [...item.data, typeof props.cpu_usage === 'number' && Number.isFinite(props.cpu_usage) ? props.cpu_usage : null]
      : [...item.data, readLiveCoreUsage(index - 1)],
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
    max: 100,
    animate: true,
    showLegend: seriesList.value.length > 1,
    tooltipFormatter: (value, label) => `${label}: ${Number.isFinite(value) ? value : '-'}%`,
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
