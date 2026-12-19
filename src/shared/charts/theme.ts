/**
 * 图表深浅色主题解析与 option 配色注入。
 *
 * 宿主页面通过 Vuetify 管理主题，但图表封装也会被插件运行时与单元测试挂载，
 * 这些场景未必存在 Vuetify 应用。这里优先读取 Vuetify 主题，取不到时退回
 * 观察承载主题类名的元素，保证任何环境下都能拿到当前主题且可响应切换。
 *
 * 除读取主题外，本模块还把「图表外壳」的配色（坐标轴文字、网格线、图例文字、
 * tooltip）注入到调用方传入的 option 里：插件与业务代码只声明数据与布局时，
 * 深浅色切换也不会出现深色背景上的深灰文字或白色 tooltip。
 */
import { computed, onBeforeUnmount, ref, type ComputedRef, type Ref } from 'vue'
import { useTheme } from 'vuetify'

import { echarts } from './echarts'

/** 浅色主题的兜底色板，用于没有 Vuetify 上下文时降级。 */
const FALLBACK_THEME_COLORS: Record<string, string> = {
  'on-surface': '#1A1C1E',
  'on-surface-variant': '#344054',
  primary: '#1867C0',
  warning: '#FB8C00',
  error: '#D32F2F',
}

/** 浅色主题的图表外壳配色。 */
export const CHART_LIGHT_THEME = {
  textColor: 'rgba(71, 85, 105, 0.82)',
  axisLineColor: 'rgba(15, 23, 42, 0.28)',
  splitLineColor: 'rgba(15, 23, 42, 0.08)',
  axisPointerColor: 'rgba(15, 23, 42, 0.28)',
  legendInactiveColor: 'rgba(71, 85, 105, 0.4)',
  tooltipBackground: 'rgba(255, 255, 255, 0.98)',
  tooltipBorderColor: 'rgba(15, 23, 42, 0.12)',
  tooltipTextColor: '#1A1C1E',
  palette: ['#1867C0', '#20A7A5', '#F5A623', '#8A62D3', '#D64545', '#4A90A4', '#62748A', '#D06B9A'],
} as const

/** 暗色主题的图表外壳配色，整体提亮以保证深色背景上的对比度。 */
export const CHART_DARK_THEME = {
  textColor: 'rgba(226, 232, 240, 0.78)',
  axisLineColor: 'rgba(226, 232, 240, 0.28)',
  splitLineColor: 'rgba(255, 255, 255, 0.1)',
  axisPointerColor: 'rgba(226, 232, 240, 0.45)',
  legendInactiveColor: 'rgba(226, 232, 240, 0.32)',
  tooltipBackground: 'rgba(30, 34, 42, 0.96)',
  tooltipBorderColor: 'rgba(226, 232, 240, 0.16)',
  tooltipTextColor: '#F3F4F6',
  palette: ['#60A5FA', '#2DD4BF', '#FBBF24', '#A78BFA', '#F87171', '#38BDF8', '#94A3B8', '#F472B6'],
} as const

/** 注册到 ECharts 的浅色主题名。 */
export const CHART_THEME_NAME_LIGHT = 'tenon-light'

/** 注册到 ECharts 的暗色主题名。 */
export const CHART_THEME_NAME_DARK = 'tenon-dark'

/**
 * 构造 ECharts 主题对象。
 *
 * 背景必须显式透明：ECharts 内置 dark 主题会画一块独立底色，与宿主卡片
 * 背景不一致，图上会出现一个色块边界。
 *
 * @param theme 配色基线。
 * @param dark 是否暗色主题。
 * @returns ECharts 主题对象。
 */
export function buildEChartsTheme(theme: typeof CHART_LIGHT_THEME | typeof CHART_DARK_THEME, dark: boolean): Record<string, unknown> {
  return {
    darkMode: dark,
    backgroundColor: 'transparent',
    color: [...theme.palette],
    textStyle: { color: theme.textColor },
    legend: {
      textStyle: { color: theme.textColor },
      inactiveColor: theme.legendInactiveColor,
      pageTextStyle: { color: theme.textColor },
    },
    tooltip: {
      backgroundColor: theme.tooltipBackground,
      borderColor: theme.tooltipBorderColor,
      textStyle: { color: theme.tooltipTextColor },
      axisPointer: { lineStyle: { color: theme.axisPointerColor } },
    },
    categoryAxis: axisTheme(theme),
    valueAxis: axisTheme(theme),
    timeAxis: axisTheme(theme),
    logAxis: axisTheme(theme),
  }
}

/**
 * 构造坐标轴主题片段。
 *
 * @param theme 配色基线。
 * @returns 坐标轴主题。
 */
function axisTheme(theme: typeof CHART_LIGHT_THEME | typeof CHART_DARK_THEME): Record<string, unknown> {
  return {
    axisLine: { lineStyle: { color: theme.axisLineColor } },
    axisLabel: { color: theme.textColor },
    splitLine: { lineStyle: { color: theme.splitLineColor } },
    minorSplitLine: { lineStyle: { color: theme.splitLineColor } },
  }
}

/** 是否已注册过主题，避免重复注册。 */
let themesRegistered = false

/**
 * 注册深浅色图表主题（幂等）。
 *
 * 在 EChart 组件加载时调用；插件运行时复用同一份注册表，插件无需自行注册。
 */
export function ensureChartThemes(): void {
  if (themesRegistered) return
  if (typeof echarts.registerTheme !== 'function') return
  echarts.registerTheme(CHART_THEME_NAME_LIGHT, buildEChartsTheme(CHART_LIGHT_THEME, false))
  echarts.registerTheme(CHART_THEME_NAME_DARK, buildEChartsTheme(CHART_DARK_THEME, true))
  themesRegistered = true
}

/**
 * 按当前模式取主题名。
 *
 * @param dark 是否暗色主题。
 * @returns 已注册的主题名。
 */
export function chartThemeName(dark: boolean): string {
  return dark ? CHART_THEME_NAME_DARK : CHART_THEME_NAME_LIGHT
}

/** 判断元素是否带暗色主题类名。 */
function hasDarkClass(element: Element | null): boolean {
  return Boolean(element?.classList?.contains('v-theme--dark'))
}

/** 判断元素是否带浅色主题类名。 */
function hasLightClass(element: Element | null): boolean {
  return Boolean(element?.classList?.contains('v-theme--light'))
}

/** 判断根节点当前是否为暗色主题。 */
function readDarkFromDom(): boolean {
  if (typeof document === 'undefined') return false
  // Vuetify 把主题类名打在 `.v-application` 上而不是 `<html>`，只看根节点
  // 会在没有 Vuetify 上下文的挂载点（插件容器、独立页面）永远得到浅色。
  if (hasDarkClass(document.documentElement)) return true
  const application = document.querySelector('.v-application')
  if (hasDarkClass(application)) return true
  if (hasLightClass(application)) return false
  return false
}

/**
 * 获取响应式的暗色主题标记。
 *
 * @returns 主题为暗色时值为 true 的计算属性或引用。
 */
export function useChartDarkTheme(): ComputedRef<boolean> | Ref<boolean> {
  try {
    const theme = useTheme()
    return computed(() => theme.global.current.value.dark)
  } catch {
    // 当前上下文没有 Vuetify 应用，退回观察主题类名。
  }

  const dark = ref(readDarkFromDom())
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return dark
  }
  const observer = new MutationObserver(() => {
    dark.value = readDarkFromDom()
  })
  // 主题类名挂在 `.v-application` 上，且该节点可能在挂载后才创建，
  // 因此必须观察整棵文档树的 class 变化而不是只看根节点。
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
    subtree: true,
  })
  onBeforeUnmount(() => {
    observer.disconnect()
  })
  return dark
}

/**
 * 获取响应式的 Vuetify 主题色板。
 *
 * 组件里不能直接 `useTheme()`：插件运行时与单元测试可能没有 Vuetify 上下文，
 * 那样会在 setup 阶段抛错让整个页面挂载失败。这里统一做降级。
 *
 * 读取的是主题对象而不是 DOM 计算样式：主题切换时 DOM 上的 CSS 变量可能还没
 * 刷新，从 DOM 取色会拿到旧主题的值，表现就是「暗色模式下文字仍是深灰」。
 *
 * @returns 主题色板，缺失时回退到内置浅色值。
 */
export function useChartThemeColors(): ComputedRef<Record<string, string>> {
  try {
    const theme = useTheme()
    return computed(() => (theme.global.current.value.colors || {}) as Record<string, string>)
  } catch {
    return computed(() => ({ ...FALLBACK_THEME_COLORS }))
  }
}

/**
 * 把 Vuetify 主题色值转换成图表可直接使用的颜色。
 *
 * Vuetify 的主题色在不同来源下有三种形态：
 * - 十六进制（`#1867C0`，写在主题配置里的形态）
 * - 裸三元组（`238,242,247`，读 CSS 变量时的形态）
 * - 完整颜色串（`rgb(...)` / `rgba(...)`）
 *
 * 前两种都必须显式处理：把裸三元组直接交给 ECharts 会导致解析失败，
 * 表现为形状被渲染成默认白色（曾导致在线率环出现一圈白边）。
 *
 * @param value 主题色值。
 * @param alpha 需要的透明度。
 * @returns `rgb()` / `rgba()` 颜色，无法解析时退回中性灰。
 */
export function themeColorToRgba(value: string | undefined, alpha = 1): string {
  if (typeof value !== 'string' || !value.trim()) {
    return alpha === 1 ? 'rgb(128, 128, 128)' : `rgba(128, 128, 128, ${alpha})`
  }
  const raw = value.trim()

  // 裸三元组：`238,242,247` 或 `238, 242, 247`
  const triplet = raw.match(/^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/)
  if (triplet) {
    const [r, g, b] = [Number(triplet[1]), Number(triplet[2]), Number(triplet[3])]
    return alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`
  }

  const hex = raw.replace('#', '')
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    return alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`
  }

  // 已经是完整颜色串：透明度交给调用方自行处理，避免破坏原有语义。
  return raw
}
