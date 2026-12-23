<template>
  <div class="accelerator-watch">
    <EChart
      v-if="hasData"
      :option="option"
      :fill="true"
    />
    <div v-else class="empty">{{ $t('node.accelerator.noData') }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption, type ChartSeriesInput } from '@/shared/charts/echarts'
import { formatChartTimeLabel, parseChartTimestampMs, trimWindow } from '@/shared/charts/series'
import { useChartDarkTheme } from '@/shared/charts/theme'
import { acceleratorSeriesKey } from '@/shared/utils/acceleratorDisplay'
import type { UsageEntry } from '@/types/api'

/** 加速器实时用量。 */
interface AcceleratorUsage {
  /** 后端下发的稳定标识。 */
  id?: string
  /** 型号名。 */
  name?: string
  /** 厂商。 */
  vendor?: string
  /** 类型。 */
  type?: string
  /** 物理索引。 */
  index?: number | string
  /** 利用率。 */
  usage?: number | null
}

/**
 * 加速器实时利用率图表。
 *
 * 每张卡一条折线且不填面积：多卡叠加面积会互相遮挡，折线更易分辨。
 * 序列按稳定键匹配，避免同型号多卡互相串线。
 */
const props = defineProps<{
  /** 当前时刻各加速器用量。 */
  usage_data?: AcceleratorUsage[]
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
const seriesList = ref<ChartSeriesInput[]>([])
const knownKeys = ref<string[]>([])
let lastRawTimestamp = ''

/** 是否已有可展示的数据。 */
const hasData = computed(() => (props.usage_data && props.usage_data.length > 0) || seriesList.value.length > 0)

/**
 * 生成用于区分数据序列的稳定键。
 *
 * 只用名称会让同型号的多张卡合并成一条线，后续设备的读数永远画不出来。
 */
function deviceKey(item: AcceleratorUsage): string {
  return acceleratorSeriesKey(item)
}

/** 序列展示名：保持可读文案，与内部键解耦。 */
function deviceLabel(item: AcceleratorUsage): string {
  return item.name || `${item.vendor || ''} ${item.type || t('node.accelerator.fallbackName')} ${item.index ?? ''}`.trim()
}

/** 为新出现的设备补充序列，并用 null 填充此前已存在的点以保持长度一致。 */
function ensureSeries(items: readonly AcceleratorUsage[]): void {
  const padLen = labels.value.length
  let nextKeys = knownKeys.value
  let nextSeries = seriesList.value
  let changed = false
  for (const item of items) {
    const key = deviceKey(item)
    if (!key || nextKeys.includes(key)) continue
    if (!changed) {
      nextKeys = [...nextKeys]
      nextSeries = [...nextSeries]
      changed = true
    }
    nextKeys.push(key)
    nextSeries.push({
      label: deviceLabel(item),
      data: new Array<null>(padLen).fill(null),
      area: false,
      smooth: true,
      lineWidth: 2,
      pointRadius: 0,
    })
  }
  if (changed) {
    knownKeys.value = nextKeys
    seriesList.value = nextSeries
  }
}

function seedHistory(entries: readonly UsageEntry[]): void {
  if (!entries.length) return
  for (const entry of entries) {
    if (entry.accelerator_usage?.length) {
      ensureSeries(entry.accelerator_usage)
    }
  }
  if (knownKeys.value.length === 0) return

  const histLabels: string[] = []
  const histTimestamps: (number | null)[] = []
  const histBySeries: (number | null)[][] = Array.from({ length: knownKeys.value.length }, () => [])

  let latestHistMs = -Infinity
  for (const entry of entries) {
    const tsMs = parseChartTimestampMs(entry.timestamp)
    if (tsMs !== null && tsMs > latestHistMs) latestHistMs = tsMs
    histLabels.push(formatChartTimeLabel(entry.timestamp))
    histTimestamps.push(tsMs)
    const byKey = new Map<string, AcceleratorUsage>()
    for (const item of entry.accelerator_usage || []) {
      const key = deviceKey(item)
      if (key && !byKey.has(key)) byKey.set(key, item)
    }
    for (let sIdx = 0; sIdx < knownKeys.value.length; sIdx++) {
      const device = byKey.get(knownKeys.value[sIdx])
      histBySeries[sIdx].push(device?.usage ?? null)
    }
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
  const mergedSeries = seriesList.value.map((item, sIdx) => ({
    ...item,
    data: [...histBySeries[sIdx], ...tailIndices.map(i => item.data[i] ?? null)],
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

  const currentDevices = props.usage_data || []
  ensureSeries(currentDevices)
  if (knownKeys.value.length === 0) {
    lastRawTimestamp = rawTs
    return
  }

  const byKey = new Map<string, AcceleratorUsage>()
  for (const item of currentDevices) {
    const key = deviceKey(item)
    if (key && !byKey.has(key)) byKey.set(key, item)
  }

  const nextLabels = [...labels.value, formatChartTimeLabel(rawTs)]
  const nextTimestamps = [...timestamps.value, tsMs]
  const nextSeries = seriesList.value.map((item, index) => {
    const device = byKey.get(knownKeys.value[index])
    return { ...item, data: [...item.data, device?.usage ?? null] }
  })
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
    tooltipFormatter: (value, label) => `${label}: ${Number.isFinite(value) ? value : 0}%`,
    valueFormatter: value => `${value}%`,
  }, isDark.value),
)
</script>

<style scoped>
.accelerator-watch {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: rgba(var(--v-theme-on-surface), 0.62);
}
</style>
