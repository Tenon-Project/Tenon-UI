/**
 * 图表配色与主题色解析。
 *
 * 图表的颜色有两类来源：Vuetify 主题变量（`rgb(var(--v-theme-primary))` 这类
 * 字符串，需要读取计算样式才能得到真实 rgba），以及固定的语义色序列。这里把
 * 两者统一成图表可直接消费的颜色，避免每个组件各自重复解析。
 */

/** 主题变量写法：`rgb(var(--v-theme-x))` 或 `rgba(var(--v-theme-x), alpha)`。 */
const THEME_RGB_PATTERN = /^rgb\(var\(--v-theme-([^)]+)\)\)$/
const THEME_RGBA_PATTERN = /^rgba\(var\(--v-theme-([^)]+)\),\s*([0-9.]+)\)$/

/** 主题变量缺失时使用的回退色，与 Vuetify 默认主题的 primary 接近。 */
const FALLBACK_THEME_RGB = '79, 195, 247'

/**
 * 找到实际承载 Vuetify 主题变量的元素。
 *
 * Vuetify 把 `--v-theme-*` 注入到 `.v-application`（带 `.v-theme--dark` /
 * `.v-theme--light` 变体），而不是 `:root`。从 `:root` 读取会拿到空值并静默
 * 落回内置兜底色，表现就是「暗色模式下图表文字仍是深灰」。这里按作用节点、
 * 主题类名、`.v-application`、文档根节点逐级兜底。
 *
 * @param root 调用方提供的参照节点。
 * @returns 命中主题变量的元素。
 */
function resolveThemeScope(root?: Element | null): Element {
  if (typeof document === 'undefined') {
    return root ?? ({} as Element)
  }
  const candidates: (Element | null)[] = [
    root?.closest('.v-theme--dark, .v-theme--light') ?? null,
    root ?? null,
    document.querySelector('.v-theme--dark, .v-theme--light'),
    document.querySelector('.v-application'),
    document.documentElement,
  ]
  for (const scope of candidates) {
    if (!scope) continue
    const value = getComputedStyle(scope).getPropertyValue('--v-theme-primary').trim()
    if (value) return scope
  }
  return document.documentElement
}

/**
 * 读取指定主题色变量的真实 rgba 值。
 *
 * @param name 主题色名，例如 `primary`。
 * @param alpha 需要叠加的透明度，默认不透明。
 * @param root 读取样式的作用节点，用于区分深浅色主题。
 * @returns 可直接交给图表的 `rgba(...)` 字符串。
 */
export function getThemeColor(name: string, alpha = 1, root?: Element | null): string {
  const scope = resolveThemeScope(root)
  const value = getComputedStyle(scope).getPropertyValue(`--v-theme-${name}`).trim()
  const rgb = value || FALLBACK_THEME_RGB
  return alpha === 1 ? `rgb(${rgb})` : `rgba(${rgb}, ${alpha})`
}
export const LIGHT_CHART_COLORS: readonly string[] = [
  '#1867C0',
  '#20A7A5',
  '#F5A623',
  '#8A62D3',
  '#D64545',
  '#4A90A4',
  '#62748A',
  '#D06B9A',
  '#4D78CC',
  '#5D9B62',
]

/** 暗色主题下的图表语义色序列，整体提亮以保证深色背景上的对比度。 */
export const DARK_CHART_COLORS: readonly string[] = [
  '#9BB7D4',
  '#4FD1C5',
  '#FFC857',
  '#B79CED',
  '#FF6B6B',
  '#6FB3C4',
  '#94A6BC',
  '#E88FB4',
  '#7FA6E0',
  '#8CC98F',
]

/**
 * 大屏固定深色背景上的图表配色。
 *
 * 大屏不走 Vuetify 主题切换，配色需要直接给出具体色值。
 */
export const SCREEN_CHART_COLORS: readonly string[] = [
  'rgba(0, 229, 255, 1)',
  'rgba(255, 206, 86, 1)',
  'rgba(255, 99, 132, 1)',
  'rgba(75, 192, 192, 1)',
  'rgba(153, 102, 255, 1)',
]

/** 大屏坐标轴文字颜色。 */
export const SCREEN_AXIS_LABEL_COLOR = 'rgba(255, 255, 255, 0.7)'

/** 大屏坐标轴网格线颜色。 */
export const SCREEN_AXIS_SPLIT_COLOR = 'rgba(255, 255, 255, 0.06)'

/** 大屏 tooltip 背景色。 */
export const SCREEN_TOOLTIP_BACKGROUND = 'rgba(15, 23, 42, 0.95)'

/** 大屏 tooltip 边框色。 */
export const SCREEN_TOOLTIP_BORDER = 'rgba(0, 229, 255, 0.3)'

/**
 * 解析 `rgba()` / `rgb()` 字符串中的透明度，用于生成同色系的面积渐变。
 *
 * @param color 任意 CSS 颜色字符串。
 * @returns 形如 `rgba(r, g, b, a)` 的元组分量；无法解析时返回 null。
 */
function splitRgba(color: string): { rgb: string; alpha: number } | null {
  const rgbaMatch = color.match(/^rgba\(\s*([0-9]+)\s*,\s*([0-9]+)\s*,\s*([0-9]+)\s*,\s*([0-9.]+)\s*\)$/)
  if (rgbaMatch) {
    return {
      rgb: `${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}`,
      alpha: Number(rgbaMatch[4]),
    }
  }
  const rgbMatch = color.match(/^rgb\(\s*([0-9]+)\s*,\s*([0-9]+)\s*,\s*([0-9]+)\s*\)$/)
  if (rgbMatch) {
    return {
      rgb: `${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}`,
      alpha: 1,
    }
  }
  return null
}

/**
 * 把绘图输入里的主题变量写法解析成具体颜色。
 *
 * 图表 option 里既可能直接给具体色值，也可能给 `rgb(var(--v-theme-x))`，
 * 后者必须先解析，因为 canvas 无法理解 CSS 变量。
 *
 * @param color 待解析的颜色或颜色数组。
 * @param root 读取样式的作用节点，用于区分深浅色主题。
 * @returns 已解析的颜色；非主题变量写法原样返回。
 */
export function resolveCssColor(color: string, root?: Element | null): string
export function resolveCssColor(color: readonly string[], root?: Element | null): string[]
export function resolveCssColor(
  color: string | readonly string[],
  root?: Element | null,
): string | string[] {
  if (Array.isArray(color)) {
    return color.map(item => resolveCssColor(item, root))
  }
  const rgbaMatch = String(color).match(THEME_RGBA_PATTERN)
  if (rgbaMatch) {
    return getThemeColor(rgbaMatch[1], Number(rgbaMatch[2]), root)
  }
  const rgbMatch = String(color).match(THEME_RGB_PATTERN)
  if (rgbMatch) {
    return getThemeColor(rgbMatch[1], 1, root)
  }
  return color as string
}

/**
 * 按主题返回图表语义色序列。
 *
 * @param dark 是否暗色主题。
 * @returns 语义色数组。
 */
export function chartPalette(dark: boolean): readonly string[] {
  return dark ? DARK_CHART_COLORS : LIGHT_CHART_COLORS
}

/**
 * 从一组颜色里按索引循环取色。
 *
 * @param index 数据序列索引。
 * @param dark 是否暗色主题。
 * @returns 对应颜色。
 */
export function paletteColor(index: number, dark = false): string {
  const colors = chartPalette(dark)
  return colors[index % colors.length]
}

/**
 * 生成面积图的纵向渐变定义。
 *
 * @param color 面积主色，支持 `rgb()` / `rgba()` 与十六进制写法。
 * @param topAlpha 顶部透明度，默认 0.32。
 * @param bottomAlpha 底部透明度，默认 0.02。
 * @returns ECharts `linear` 渐变对象。
 */
export function areaGradient(
  color: string,
  topAlpha = 0.32,
  bottomAlpha = 0.02,
): { type: 'linear'; x: number; y: number; x2: number; y2: number; colorStops: { offset: number; color: string }[] } {
  const resolved = resolveCssColor(color)
  const parts = splitRgba(resolved)
  const topColor = parts ? `rgba(${parts.rgb}, ${topAlpha})` : resolved
  const bottomColor = parts ? `rgba(${parts.rgb}, ${bottomAlpha})` : resolved
  return {
    type: 'linear',
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: topColor },
      { offset: 1, color: bottomColor },
    ],
  }
}
