<template>
  <v-sheet
    :height="resolvedHeight"
    class="chart-sheet"
    :class="{ 'chart-sheet--fill': fill }"
    width="100%"
  >
    <div ref="container" class="chart-container">
      <EChart
        :option="option"
        :height="fill ? undefined : height"
        :fill="fill"
        :paused="paused"
        :empty="isEmpty"
        :empty-text="emptyText"
      />
    </div>
  </v-sheet>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import EChart from '@/shared/charts/EChart.vue'
import { buildBarOption, buildLineOption, type ChartSeriesInput } from '@/shared/charts/echarts'
import { resolveCssColor, getThemeColor } from '@/shared/charts/palette'

/**
 * 通用趋势/分布图表。
 *
 * 承接仪表盘里所有折线、面积与条形展示：数据序列先解析主题变量色，再交给
 * 共享图表层构造 option。组件名与文件路径保持不变，供既有调用方直接复用。
 */
const props = withDefaults(
  defineProps<{
    /** 数据序列。 */
    datasets: ChartSeriesInput[]
    /** 横轴标签。 */
    labels: string[]
    /** 图表类型。 */
    type?: 'line' | 'bar'
    /** 固定高度；`fill` 为 true 时忽略。 */
    height?: number | string
    /** 是否撑满父容器高度。 */
    fill?: boolean
    /** 暂停重绘。 */
    paused?: boolean
    /** 追加的 ECharts option，深度覆盖默认值。 */
    options?: Record<string, unknown>
    /** 数值轴显示格式。 */
    valueFormatter?: (value: number) => string
    /** 空态文案。 */
    emptyText?: string
  }>(),
  {
    type: 'line',
    height: 180,
    fill: false,
    paused: false,
    options: () => ({}),
    emptyText: '',
  },
)

defineSlots<{
  /** 自定义空态内容。 */
  empty?: () => unknown
}>()

/** 外层容器高度：`fill` 模式交给父级决定。 */
const resolvedHeight = computed(() => (props.fill ? undefined : props.height))

/** 是否为空数据：没有序列。 */
const isEmpty = computed(() => props.datasets.length === 0)

/**
 * 递归合并 option，数组整体替换而非按索引合并。
 *
 * @param base 默认 option。
 * @param override 调用方覆盖项。
 * @returns 合并结果。
 */
function mergeOption(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...base }
  Object.entries(override).forEach(([key, value]) => {
    const current = merged[key]
    if (
      value
      && typeof value === 'object'
      && !Array.isArray(value)
      && current
      && typeof current === 'object'
      && !Array.isArray(current)
    ) {
      merged[key] = mergeOption(current as Record<string, unknown>, value as Record<string, unknown>)
    } else {
      merged[key] = value
    }
  })
  return merged
}

/**
 * 把带主题变量的序列颜色解析成具体色值。
 *
 * @returns 解析后的序列。
 */
const resolvedSeries = computed<ChartSeriesInput[]>(() =>
  props.datasets.map(dataset => ({
    ...dataset,
    color: dataset.color ? resolveCssColor(dataset.color) : undefined,
  })),
)

/** 最终图表 option：先按类型构造基线，再合并调用方覆盖项。 */
const option = computed(() => {
  const input = {
    labels: props.labels,
    series: resolvedSeries.value,
    valueFormatter: props.valueFormatter,
    showLegend: resolvedSeries.value.length > 1,
    // 仪表盘跟随 Vuetify 主题，轴标签与网格线要取主题色而非大屏的深色常量。
    axisLabelColor: getThemeColor('on-surface', 0.82),
    splitLineColor: getThemeColor('on-surface', 0.12),
  }
  const base = props.type === 'bar'
    ? buildBarOption(input, false, false)
    : buildLineOption(input)
  return mergeOption(base, props.options)
})
</script>

<style scoped>
.chart-sheet {
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: transparent;
}

.chart-sheet--fill {
  height: 100%;
}

.chart-container {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
</style>
