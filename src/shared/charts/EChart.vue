<template>
  <div class="echart" :style="wrapperStyle">
    <div v-if="showEmpty" class="echart__empty">
      <slot name="empty">
        <span>{{ emptyText }}</span>
      </slot>
    </div>
    <div v-show="!showEmpty" ref="host" class="echart__host" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { echarts, type EChartsOption } from './echarts'
import { chartThemeName, ensureChartThemes, useChartDarkTheme } from './theme'

/**
 * ECharts 生命周期封装。
 *
 * 负责实例创建、option 更新、容器尺寸变化重排与卸载释放，并处理三件容易漏掉
 * 的事：拖拽仪表盘时暂停重绘、深浅色主题切换后重新上色、数据为空时显示空态
 * 而不是一片空白画布。
 */
const props = withDefaults(
  defineProps<{
    /** ECharts option。 */
    option: EChartsOption | Record<string, unknown>
    /** 固定高度；`fill` 为 true 时忽略。 */
    height?: number | string
    /** 是否撑满父容器高度。 */
    fill?: boolean
    /** 暂停重绘（拖拽/缩放仪表盘时避免抖动）。 */
    paused?: boolean
    /** 数据加载中。 */
    loading?: boolean
    /** 是否为空数据；为 true 时显示空态。 */
    empty?: boolean
    /** 空态文案。 */
    emptyText?: string
  }>(),
  {
    height: 180,
    fill: false,
    paused: false,
    loading: false,
    empty: false,
    emptyText: '',
  },
)

defineSlots<{
  /** 自定义空态内容。 */
  empty?: () => unknown
}>()

const host = ref<HTMLDivElement | null>(null)

let chart: ReturnType<typeof echarts.init> | null = null
let resizeObserver: ResizeObserver | null = null
let resizeFrame = 0
/** 暂停期间是否积压了待应用的更新。 */
let pendingUpdate = false
/** 用户点击图例后记录的显隐状态；序列名集合未变时持续保留，避免实时刷新重置筛选。 */
let userLegendSelected: Record<string, boolean> | null = null
let trackedSeriesSignature = ''

/** 是否显示空态：加载中不算空，避免闪烁。 */
const showEmpty = computed(() => props.empty && !props.loading)

/** 外层容器样式：`fill` 时撑满，否则用给定高度。 */
const wrapperStyle = computed(() => ({
  height: props.fill ? '100%' : typeof props.height === 'number' ? `${props.height}px` : props.height,
}))

/** 当前主题是否为暗色，主题切换时用于清除旧配色重绘。 */
const isDark = useChartDarkTheme()

/** 提取当前 option 中所有序列名称签名，用于识别序列集合是否变化。 */
function extractSeriesSignature(option: EChartsOption | Record<string, unknown>): string {
  const rawSeries = (option as { series?: unknown } | null | undefined)?.series
  if (!Array.isArray(rawSeries)) return ''
  return rawSeries
    .map(item => (item && typeof item === 'object' ? String((item as { name?: unknown }).name ?? '') : ''))
    .join('\0')
}

/** 构造应用到实例的 option：在序列未变时保留用户通过图例点击选择的显隐状态。 */
function buildEffectiveOption(): EChartsOption | Record<string, unknown> {
  const raw = props.option
  if (!userLegendSelected || !raw || typeof raw !== 'object') return raw
  const legend = (raw as { legend?: unknown }).legend
  if (Array.isArray(legend)) {
    return {
      ...raw,
      legend: legend.map(entry => (
        entry && typeof entry === 'object'
          ? { ...(entry as Record<string, unknown>), selected: { ...userLegendSelected } }
          : entry
      )),
    }
  }
  if (legend && typeof legend === 'object') {
    return {
      ...raw,
      legend: {
        ...(legend as Record<string, unknown>),
        selected: { ...userLegendSelected },
      },
    }
  }
  return raw
}

/** 记录用户点击图例后的显隐状态。 */
function handleLegendSelectChanged(event: unknown): void {
  const selected = (event as { selected?: unknown } | null | undefined)?.selected
  if (!selected || typeof selected !== 'object' || Array.isArray(selected)) return
  const next: Record<string, boolean> = {}
  for (const [key, value] of Object.entries(selected as Record<string, unknown>)) {
    next[key] = Boolean(value)
  }
  userLegendSelected = next
  trackedSeriesSignature = extractSeriesSignature(props.option)
}

/**
 * 应用 option 到实例。
 *
 * `notMerge` 为 true 时完全替换旧配置，用于主题切换后清掉旧颜色。
 *
 * @param notMerge 是否整体替换而非合并。
 */
function applyOption(notMerge = false): void {
  if (!chart) return
  const nextSignature = extractSeriesSignature(props.option)
  if (userLegendSelected && nextSignature !== trackedSeriesSignature) {
    userLegendSelected = null
  }
  trackedSeriesSignature = nextSignature
  try {
    chart.setOption(buildEffectiveOption(), { notMerge, lazyUpdate: false })
  } catch {
    // 渲染环境在重绘阶段失效时保持组件存活，等下一次尺寸或主题变化再尝试。
  }
}

/** 按容器尺寸重排实例。 */
function resize(): void {
  if (!chart) return
  try {
    chart.resize()
  } catch {
    // 尺寸为 0 或实例已失效时忽略，避免中断上层渲染。
  }
}

/** 用 rAF 合并连续的尺寸变化通知。 */
function scheduleResize(): void {
  if (props.paused) {
    pendingUpdate = true
    return
  }
  if (resizeFrame) cancelAnimationFrame(resizeFrame)
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0
    resize()
  })
}

/** 创建实例并挂上尺寸监听。 */
function createChart(): void {
  if (!host.value || chart || props.empty) return
  ensureChartThemes()
  try {
    // 主题在 init 时绑定：坐标轴、图例与 tooltip 的默认配色由注册主题给出，
    // 调用方只声明数据与布局也能在深浅色下保持可读。
    chart = echarts.init(host.value, chartThemeName(isDark.value), { renderer: 'canvas' })
  } catch {
    // 当前环境不支持 canvas（无头测试、降级浏览器）：放弃绘制，
    // 组件仍保持可挂载，避免上层页面因图表初始化失败整体崩掉。
    chart = null
    return
  }
  if (typeof chart.on === 'function') {
    chart.on('legendselectchanged', handleLegendSelectChanged)
  }
  applyOption(true)
  resize()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      scheduleResize()
    })
    resizeObserver.observe(host.value)
  }
}

/** 释放实例与监听。 */
function destroyChart(): void {
  if (resizeFrame) {
    cancelAnimationFrame(resizeFrame)
    resizeFrame = 0
  }
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
  if (chart) {
    const instance = chart
    chart = null
    if (typeof instance.off === 'function') {
      instance.off('legendselectchanged', handleLegendSelectChanged)
    }
    instance.dispose()
  }
}

onMounted(() => {
  createChart()
})

/**
 * 暴露当前生效的 option 与画布尺寸。
 *
 * 供调用方做导出、截图或验收断言使用：ECharts 实例挂在组件内部，
 * 外部无法通过 DOM 反查到 zrender 存储。
 */
defineExpose({
  /**
   * 读取实例当前生效的 option。
   *
   * @returns ECharts option；实例尚未创建时返回 null。
   */
  getOption: (): Record<string, unknown> | null => {
    if (!chart) return null
    return chart.getOption() as Record<string, unknown>
  },
  /**
   * 读取画布像素尺寸。
   *
   * @returns 宽高；实例尚未创建时返回 null。
   */
  getSize: (): { width: number; height: number } | null => {
    if (!chart) return null
    return { width: chart.getWidth(), height: chart.getHeight() }
  },
})

onBeforeUnmount(() => {
  userLegendSelected = null
  trackedSeriesSignature = ''
  destroyChart()
})

/** option 变化时重绘；空态出现时释放实例，数据回来再重建。 */
watch(
  () => props.option,
  () => {
    if (props.paused) {
      pendingUpdate = true
      return
    }
    if (showEmpty.value) {
      destroyChart()
      return
    }
    if (!chart) {
      createChart()
      return
    }
    applyOption()
  },
)

/** 空态与加载状态切换时重建或释放实例。 */
watch(showEmpty, value => {
  if (value) {
    userLegendSelected = null
    trackedSeriesSignature = ''
    destroyChart()
    return
  }
  createChart()
})

/** 暂停解除后把积压的更新一次性补上。 */
watch(
  () => props.paused,
  value => {
    if (value || !pendingUpdate) return
    pendingUpdate = false
    if (!chart) {
      createChart()
      return
    }
    applyOption(true)
    scheduleResize()
  },
)

/** 主题切换后按新主题重建实例并重绘。 */
watch(isDark, () => {
  if (!chart) return
  // 主题只在 init 时生效，仅重设 option 无法改变坐标轴、图例与 tooltip 的默认配色。
  destroyChart()
  createChart()
})
</script>

<style scoped>
.echart {
  position: relative;
  width: 100%;
  min-width: 0;
  min-height: 0;
}

.echart__host {
  width: 100%;
  height: 100%;
  min-height: 0;
}

.echart__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-height: 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 13px;
  text-align: center;
}
</style>
