<template>
  <div class="chart-container">
    <EChart
      :option="option"
      :fill="true"
      :empty="isEmpty"
      :empty-text="$t('screen.charts.empty.noEvents')"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption } from '@/shared/charts/echarts'
import { SCREEN_AXIS_LABEL_COLOR } from '@/shared/charts/palette'
import { formatBrowserDateTime, parseDateTime } from '@/shared/time/datetime'

/** 大屏告警趋势：每次快照携带同一授权范围的历史及当前采样。 */
const props = withDefaults(defineProps<{
  data?: unknown
  onlineCount?: number
}>(), { onlineCount: 0 })

const { t } = useI18n()
const MAX_POINTS = 10
const seriesLabel = computed(() => t('screen.modules.stats.warningCount'))

/** 只接受真实有效时间戳和非负整数；不能把空占位当成零告警记录。 */
function parsePoint(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null
  const { time, data } = raw as { time?: unknown; data?: unknown }
  if (typeof time !== 'string' || typeof data !== 'number' || !Number.isSafeInteger(data) || data < 0) return null
  const instant = parseDateTime(time)
  if (!instant) return null
  const label = formatBrowserDateTime(instant, {
    hour: '2-digit', minute: '2-digit', second: undefined,
    year: undefined, month: undefined, day: undefined,
  })
  return label ? { instant: instant.getTime(), label, data } : null
}

/**
 * 直接从当前完整快照计算，而不是在组件挂载后累计推送。
 * 历史重拉、懒加载及授权范围变更不会保留旧数据；当前点覆盖同一分钟的历史点。
 */
const points = computed(() => {
  const raw = props.data
  if (!raw || typeof raw !== 'object') return []
  const history = (raw as { history?: unknown }).history
  const candidates = [...(Array.isArray(history) ? history : []), raw]
  const byMinute = new Map<number, NonNullable<ReturnType<typeof parsePoint>>>()
  for (const candidate of candidates) {
    const point = parsePoint(candidate)
    if (!point) continue
    const minute = Math.floor(point.instant / 60_000)
    const previous = byMinute.get(minute)
    if (!previous || previous.instant <= point.instant) byMinute.set(minute, point)
  }
  return Array.from(byMinute.values()).sort((a, b) => a.instant - b.instant).slice(-MAX_POINTS)
})
const labels = computed(() => points.value.map(point => point.label))
const values = computed(() => points.value.map(point => point.data))
const isEmpty = computed(() => points.value.length === 0)

/** 图表 option。 */
const option = computed(() => {
  const upperBound = Math.max(props.onlineCount, 1, ...values.value)
  const base = buildLineOption({
    labels: labels.value,
    series: [{ label: seriesLabel.value, data: values.value, color: '#FFC107', area: true, smooth: true, pointRadius: 0 }],
    min: 0,
    max: upperBound,
    showLegend: false,
    tooltipFormatter: (value, label) =>
      t('screen.charts.tooltip.nodesWithLabel', { label, count: value }),
    valueFormatter: value => String(value),
    padding: { top: 10, right: 12, bottom: 24, left: 4 },
  })

  return {
    ...base,
    xAxis: {
      ...(base.xAxis as Record<string, unknown>),
      axisLabel: { color: SCREEN_AXIS_LABEL_COLOR, fontSize: 10, rotate: 45 },
    },
    yAxis: {
      ...(base.yAxis as Record<string, unknown>),
      minInterval: 1,
      axisLabel: {
        ...((base.yAxis as { axisLabel?: Record<string, unknown> }).axisLabel ?? {}),
        color: SCREEN_AXIS_LABEL_COLOR,
        fontSize: 10,
      },
      splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.06)' } },
    },
  }
})
</script>

<style scoped>
.chart-container {
  position: relative;
  width: 100%;
  height: 100%;
  flex: 1;
  min-height: 0;
}
</style>
