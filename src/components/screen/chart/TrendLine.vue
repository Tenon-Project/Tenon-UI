<template>
  <div class="chart-container">
    <EChart
      :option="option"
      :fill="true"
      :empty="isEmpty"
      :empty-text="$t('screen.charts.empty.noData')"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import EChart from '@/shared/charts/EChart.vue'
import { buildLineOption } from '@/shared/charts/echarts'
import { SCREEN_AXIS_LABEL_COLOR } from '@/shared/charts/palette'
import { formatScaledByteValue, resolveByteScale, scaleByteValues } from '@/shared/charts'
import { formatBrowserDateTime } from '@/shared/time/datetime'

/** 后端下发的趋势序列。 */
interface TrendSeries {
  /** 序列名。 */
  name: string
  /** 与 labels 一一对应的数值。 */
  values: (number | null)[]
  /** 线条与面积颜色。 */
  color?: string
  /** 是否填充面积。 */
  area?: boolean
  /** 是否虚线。 */
  dashed?: boolean
}

/** 趋势图数据。 */
interface TrendData {
  /** 横轴时间标签。 */
  labels?: string[]
  /** 数据序列。 */
  series?: TrendSeries[]
}

/**
 * 大屏通用趋势图。
 *
 * 单序列填充面积以强调趋势，多序列（多节点对比）只描线避免互相遮挡；
 * 时间标签按浏览器时区格式化，避免展示成 UTC。
 */
const props = withDefaults(
  defineProps<{
    /** 趋势数据。 */
    data?: TrendData
    /** 数值单位后缀；`valueFormat` 为 `bytes` 时忽略。 */
    unit?: string
    /**
     * 数值格式化模式。
     *
     * `unit` 按 `unit` 原样拼接（百分比、已换算的 MB 等）；
     * `bytes` 把原始字节按量级自动换算成 B/KB/MB/GB/TB。
     */
    valueFormat?: 'unit' | 'bytes'
  }>(),
  {
    data: () => ({ labels: [], series: [] }),
    unit: '%',
    valueFormat: 'unit',
  },
)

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
const isEmpty = computed(() => {
  const series = props.data?.series ?? []
  return series.length === 0 || (props.data?.labels ?? []).length === 0
})

/** 字节模式下按整张图的最大值选定统一单位；非字节模式直接返回字节刻度。 */
const byteScale = computed(() => {
  if (props.valueFormat !== 'bytes') {
    return resolveByteScale(0)
  }
  let maxAbs = 0
  for (const item of props.data?.series ?? []) {
    for (const value of Array.isArray(item.values) ? item.values : []) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        maxAbs = Math.max(maxAbs, Math.abs(value))
      }
    }
  }
  return resolveByteScale(maxAbs)
})

/** 图表 option。 */
const option = computed(() => {
  const labels = (props.data?.labels ?? []).map(formatTimeLabel)
  const isBytes = props.valueFormat === 'bytes'
  const scale = byteScale.value
  const series = (props.data?.series ?? []).map(item => ({
    label: item.name,
    data: isBytes ? scaleByteValues(Array.isArray(item.values) ? item.values : [], scale) : item.values,
    color: item.color,
    area: item.area,
    dashed: item.dashed,
    smooth: true,
    pointRadius: 0,
  }))
  const formatValue = (value: number): string => isBytes
    ? `${formatScaledByteValue(value)} ${scale.unit}`
    : `${value}${props.unit}`

  const base = buildLineOption({
    labels,
    series,
    showLegend: series.length > 1,
    enableZoom: series.length > 0,
    tooltipFormatter: (value, label) => `${label}: ${formatValue(value)}`,
    valueFormatter: formatValue,
    padding: { top: 10, right: 12, bottom: series.length > 1 ? 26 : 22, left: 4 },
  })

  // 大屏固定深色背景，坐标轴与图例文字需要浅色。
  return {
    ...base,
    legend: {
      ...(base.legend as Record<string, unknown>),
      bottom: 0,
      textStyle: { color: SCREEN_AXIS_LABEL_COLOR, fontSize: 10 },
    },
    xAxis: {
      ...(base.xAxis as Record<string, unknown>),
      axisLabel: { color: SCREEN_AXIS_LABEL_COLOR, fontSize: 10, maxRotation: 0 },
    },
    yAxis: {
      ...(base.yAxis as Record<string, unknown>),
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
