/**
 * Vuetify 主题与 Monaco 主题的桥接。
 *
 * Vuetify 的主题色以 CSS 变量 `R G B` 三元组形式暴露，Monaco 需要
 * `#RRGGBB`，这里负责读取与转换，并定义两套与产品一致的编辑器主题。
 */
import type { EditorThemeName } from './types'

/** Monaco 主题定义所需的最小结构。 */
interface MonacoThemeData {
  base: 'vs' | 'vs-dark'
  inherit: boolean
  rules: { token: string; foreground?: string; fontStyle?: string }[]
  colors: Record<string, string>
}

/** 主题调色板结构。 */
export interface ThemePalette {
  surface: string
  onSurface: string
  primary: string
  error: string
  outline: string
  surfaceVariant: string
}

/** 读取失败时的浅色回退配色（取自产品 Vuetify light 主题）。 */
const LIGHT_FALLBACK: Readonly<ThemePalette> = Object.freeze({
  surface: '#FFFFFF',
  onSurface: '#1F2328',
  primary: '#1867C0',
  error: '#B00020',
  outline: '#C4C7CC',
  surfaceVariant: '#EEF2F7',
})

/** 读取失败时的深色回退配色（取自产品 Vuetify dark 主题）。 */
const DARK_FALLBACK: Readonly<ThemePalette> = Object.freeze({
  surface: '#252629',
  onSurface: '#E3E5E8',
  primary: '#9BB7D4',
  error: '#F28B82',
  outline: '#3C3F43',
  surfaceVariant: '#323438',
})

/**
 * 把 `R G B` 或 `R, G, B` 形式的三元组转为十六进制颜色。
 *
 * @param raw 原始 CSS 变量值。
 * @param fallback 解析失败时的回退色。
 * @returns `#RRGGBB` 形式的颜色。
 */
export function rgbTripletToHex(raw: string, fallback: string): string {
  const value = String(raw || '').trim()
  if (!value) return fallback
  if (value.startsWith('#')) return value
  const parts = value.split(/[\s,]+/).filter(Boolean)
  if (parts.length !== 3) return fallback
  const channels = parts.map((part) => Number(part))
  if (channels.some((channel) => !Number.isFinite(channel) || channel < 0 || channel > 255)) return fallback
  return `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`
}

/**
 * 找到实际承载 Vuetify 主题变量的元素。
 *
 * Vuetify 把 `--v-theme-*` 注入到 `.v-application`（带 `.v-theme--dark`
 * 变体），而不是 `:root`。从 `:root` 读取会拿到空值进而静默回退到内置
 * 配色，表现就是"暗色模式下编辑器仍是亮色"。因此按明暗状态选择对应的
 * 宿主元素，并逐级向上兜底。
 *
 * @param dark 是否为暗色主题。
 * @returns 命中主题变量的元素与计算样式。
 */
function resolveThemeSource(dark: boolean): { styles: CSSStyleDeclaration; scope: Element } {
  const candidates: Element[] = []
  const themeClass = dark ? '.v-theme--dark' : '.v-theme--light'
  const themed = document.querySelector(themeClass)
  if (themed) candidates.push(themed)
  const application = document.querySelector('.v-application')
  if (application) candidates.push(application)
  candidates.push(document.documentElement)

  for (const scope of candidates) {
    const styles = getComputedStyle(scope)
    if (styles.getPropertyValue('--v-theme-surface').trim()) return { styles, scope }
  }
  return { styles: getComputedStyle(document.documentElement), scope: document.documentElement }
}

/**
 * 读取 Vuetify 主题变量并转换为十六进制。
 *
 * 关键约束：深浅两套主题必须各自稳定，不能被"当前页面处于哪种模式"污染。
 * 如果页面当前是亮色，却在构造暗色主题时读到亮色变量，暗色主题的背景就会
 * 变成白色（这正是"切到暗色后编辑器仍是白底"的成因）。
 *
 * 因此这里只从 DOM 取品牌色（primary / error），背景与前景始终使用与该
 * 明暗模式匹配的固定基色；品牌色取不到时回退到内置值。
 *
 * @param dark 是否为暗色主题。
 * @returns 关键字颜色集合。
 */
export function readThemePalette(dark: boolean): ThemePalette {
  const fallback = dark ? DARK_FALLBACK : LIGHT_FALLBACK
  if (typeof document === 'undefined') return fallback
  const { styles } = resolveThemeSource(dark)
  const read = (name: string, fallbackColor: string): string =>
    rgbTripletToHex(styles.getPropertyValue(name), fallbackColor)
  // 始终以该明暗模式的固定基色为准，只借用 DOM 的品牌强调色。
  return {
    surface: fallback.surface,
    onSurface: fallback.onSurface,
    primary: read('--v-theme-primary', fallback.primary),
    error: read('--v-theme-error', fallback.error),
    outline: fallback.outline,
    surfaceVariant: fallback.surfaceVariant,
  }
}

/**
 * 构造指定明暗风格的 Monaco 主题数据。
 *
 * @param dark 是否为暗色主题。
 * @returns Monaco 主题定义。
 */
export function buildMonacoTheme(dark: boolean): MonacoThemeData {
  const palette = readThemePalette(dark)
  return {
    base: dark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: stripHash(dark ? '#6a9955' : '#008000'), fontStyle: 'italic' },
      { token: 'keyword', foreground: stripHash(dark ? '#569cd6' : '#0000ff') },
      { token: 'string', foreground: stripHash(dark ? '#ce9178' : '#a31515') },
      { token: 'number', foreground: stripHash(dark ? '#b5cea8' : '#098658') },
      { token: 'type.identifier', foreground: stripHash(dark ? '#4ec9b0' : '#267f99') },
      { token: 'variable', foreground: stripHash(dark ? '#9cdcfe' : '#001080') },
      { token: 'operator', foreground: stripHash(dark ? '#d4d4d4' : '#000000') },
      { token: 'string.link', foreground: stripHash(palette.primary) },
    ],
    colors: {
      'editor.background': palette.surface,
      'editor.foreground': palette.onSurface,
      'editorLineNumber.foreground': palette.outline,
      'editorLineNumber.activeForeground': palette.onSurface,
      'editorCursor.foreground': palette.primary,
      'editor.selectionBackground': dark ? '#264f78' : '#add6ff',
      'editor.lineHighlightBackground': palette.surfaceVariant,
      'editorIndentGuide.background1': palette.outline,
      'editorIndentGuide.activeBackground1': palette.onSurface,
      'editorError.foreground': palette.error,
      'editorWidget.background': palette.surfaceVariant,
      'editorWidget.border': palette.outline,
      'editorSuggestWidget.background': palette.surfaceVariant,
      'editorSuggestWidget.border': palette.outline,
      'editorSuggestWidget.selectedBackground': dark ? '#094771' : '#d6ebff',
      'editorGutter.background': palette.surface,
      'input.background': palette.surface,
      'dropdown.background': palette.surfaceVariant,
      'list.hoverBackground': dark ? '#2a2d2e' : '#f0f0f0',
    },
  }
}

/**
 * 去掉颜色值的 `#` 前缀，Monaco 的 token 规则要求不带前缀。
 *
 * @param color 带 `#` 的颜色。
 * @returns 不带前缀的颜色。
 */
function stripHash(color: string): string {
  return color.startsWith('#') ? color.slice(1) : color
}

/**
 * 根据明暗状态返回主题名。
 *
 * @param dark 是否为暗色主题。
 * @returns 主题名。
 */
export function themeNameFor(dark: boolean): EditorThemeName {
  return dark ? 'tenon-dark' : 'tenon-light'
}

/** Monaco 主题的注册名常量。 */
export const EDITOR_THEME_NAMES: readonly EditorThemeName[] = Object.freeze([
  'tenon-light',
  'tenon-dark',
])
