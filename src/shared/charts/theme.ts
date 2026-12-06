/**
 * 图表深浅色主题解析。
 *
 * 宿主页面通过 Vuetify 管理主题，但图表封装也会被插件运行时与单元测试挂载，
 * 这些场景未必存在 Vuetify 应用。这里优先读取 Vuetify 主题，取不到时退回
 * 观察根节点的 `v-theme--dark` 类名，保证任何环境下都能拿到当前主题且可响应切换。
 */
import { computed, onBeforeUnmount, ref, type ComputedRef, type Ref } from 'vue'
import { useTheme } from 'vuetify'

/** 浅色主题的兜底色板，用于没有 Vuetify 上下文时降级。 */
const FALLBACK_THEME_COLORS: Record<string, string> = {
  'on-surface': '#1A1C1E',
  'on-surface-variant': '#344054',
  primary: '#1867C0',
  warning: '#FB8C00',
  error: '#D32F2F',
}

/** 判断根节点当前是否为暗色主题。 */
function readDarkFromDom(): boolean {
  if (typeof document === 'undefined') return false
  return document.documentElement.classList.contains('v-theme--dark')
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
    // 当前上下文没有 Vuetify 应用，退回观察根节点类名。
  }

  const dark = ref(readDarkFromDom())
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return dark
  }
  const observer = new MutationObserver(() => {
    dark.value = readDarkFromDom()
  })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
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
