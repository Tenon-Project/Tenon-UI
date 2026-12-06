<template>
  <div ref="container" class="chart-container">
    <EChart :option="option" :fill="true" :empty="isEmpty" :empty-text="$t('screen.charts.empty.noData')" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import EChart from '@/shared/charts/EChart.vue'
import { buildBarOption } from '@/shared/charts/echarts'

/** 大屏排行项。 */
interface MetricItem {
  /** 节点或分类名。 */
  name: string
  /** 指标数值。 */
  data: number
}

/**
 * 大屏数值排行横向条形图。
 *
 * 节点名通常较长，横向条形让类目标签天然横排可读；按数值降序排列。
 * 条目上限跟随容器高度自适应：面板只有 3 行高时强行画 8 条会让每条
 * 只剩几个像素，反而不可读。
 */
const props = withDefaults(
  defineProps<{
    /** 排行数据。 */
    data?: MetricItem[]
    /** 条形主色。 */
    color?: string
    /** 数值轴上限，不传则自动。 */
    max?: number
    /** 数值单位后缀。 */
    unit?: string
    /** 最多展示的条目数硬上限。 */
    limit?: number
  }>(),
  {
    data: () => [],
    color: 'rgba(0, 229, 255, 1)',
    max: undefined,
    unit: '%',
    limit: 8,
  },
)

/** 每条条形连同间距预留的高度，低于此值类目标签会互相重叠。 */
const ROW_HEIGHT = 22

/** 容器外层，用于按实际高度推导可展示条目数。 */
const container = ref<HTMLDivElement | null>(null)
const availableHeight = ref(0)
let observer: ResizeObserver | null = null

onMounted(() => {
  if (!container.value || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(entries => {
    const height = entries[0]?.contentRect.height ?? 0
    availableHeight.value = Math.floor(height)
  })
  observer.observe(container.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

/**
 * 数值格式化：整数不带小数，其余保留一位。
 *
 * @param value 数值。
 * @returns 展示文本。
 */
function formatValue(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}${props.unit}`
}

/** 是否为空数据。 */
const isEmpty = computed(() => props.data.length === 0)

/** 按容器高度推导的条目上限，避免窄面板里类目挤在一起。 */
const visibleCount = computed(() => {
  if (availableHeight.value <= 0) return props.limit
  return Math.max(1, Math.min(props.limit, Math.floor(availableHeight.value / ROW_HEIGHT)))
})

/**
 * 按数值降序取前 N 项。
 *
 * @returns 排序后的排行项。
 */
const rankedItems = computed(() =>
  [...props.data]
    .filter(item => Number.isFinite(Number(item.data)))
    .sort((left, right) => Number(right.data) - Number(left.data))
    .slice(0, visibleCount.value),
)

/** 图表 option。 */
const option = computed(() => {
  // 横向条形图的 y 轴自下而上，反转后最大值出现在顶部。
  const ordered = [...rankedItems.value].reverse()
  return buildBarOption(
    {
      labels: ordered.map(item => item.name),
      series: [{ label: '', data: ordered.map(item => Number(item.data)), color: props.color }],
      max: props.max,
      min: 0,
      showLegend: false,
      showSplitLine: true,
      tooltipFormatter: value => formatValue(value),
      valueFormatter: value => formatValue(value),
      padding: { top: 4, right: 20, bottom: 4, left: 4 },
    },
    true,
    true,
  )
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
