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
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption } from '@/shared/charts/echarts'
import { SCREEN_AXIS_LABEL_COLOR } from '@/shared/charts/palette'
import { trimWindow } from '@/shared/charts/series'
import { formatBrowserDateTime } from '@/shared/time/datetime'

/** 单个告警趋势采样点。 */
interface AlarmTrendPoint {
  /** 采样时间。 */
  time: string
  /** 该时刻的告警数。 */
  data: number
}

/**
 * 大屏告警趋势面积图。
 *
 * 滚动保留最近 10 个采样点；数值轴上限跟随在线节点数，步长固定为 1，
 * 让「多少个节点在告警」可以直接读数。
 */
const props = withDefaults(
  defineProps<{
    /** 最新采样点。 */
    data: AlarmTrendPoint
    /** 在线节点数，作为数值轴上限。 */
    onlineCount: number
  }>(),
  {
    data: () => ({ time: '', data: 0 }),
    onlineCount: 0,
  },
)

const { t } = useI18n()

/** 滚动窗口内保留的最大点数。 */
const MAX_POINTS = 10

const labels = ref<string[]>([])
const values = ref<number[]>([])
const seriesLabel = computed(() => t('screen.modules.stats.warningCount'))

/**
 * 把时间标签格式化为时分，无法解析时回退原文。
 *
 * @param value 时间标签。
 * @returns 展示文案。
 */
const formatTimeLabel = (value: string): string =>
  formatBrowserDateTime(value, {
    hour: '2-digit',
    minute: '2-digit',
    second: undefined,
    year: undefined,
    month: undefined,
    day: undefined,
  }) || value

/** 是否为空数据。 */
const isEmpty = computed(() => labels.value.length === 0)

watch(
  () => props.data,
  value => {
    if (!value) return
    const trimmed = trimWindow(
      [...labels.value, formatTimeLabel(value.time)],
      [{ data: [...values.value, Number(value.data) || 0] }],
      MAX_POINTS,
    )
    labels.value = trimmed.labels
    values.value = trimmed.series[0].data as number[]
  },
  { deep: true },
)

/** 图表 option。 */
const option = computed(() => {
  const upperBound = Math.max(props.onlineCount, 1)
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
