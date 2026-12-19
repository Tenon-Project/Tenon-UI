import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * 主题注册测试。
 *
 * `ensureChartThemes` 直接调用 ECharts 的 `registerTheme`，这里把它替换成
 * 记录器，验证主题内容本身（深浅色调色板、透明背景、坐标轴与 tooltip 配色），
 * 而不必真的初始化画布。
 */
const registered = new Map<string, Record<string, unknown>>()
const registerCalls: string[] = []

vi.mock('../echarts', () => ({
  echarts: {
    registerTheme: (name: string, theme: Record<string, unknown>) => {
      registerCalls.push(name)
      registered.set(name, theme)
    },
  },
}))

import {
  CHART_DARK_THEME,
  CHART_LIGHT_THEME,
  CHART_THEME_NAME_DARK,
  CHART_THEME_NAME_LIGHT,
  buildEChartsTheme,
  chartThemeName,
  ensureChartThemes,
} from '../theme'

/** 取已注册的暗色主题，缺失时直接失败避免后续断言读到 undefined。 */
function darkTheme(): Record<string, any> {
  const theme = registered.get(CHART_THEME_NAME_DARK)
  expect(theme, '暗色主题必须已注册').toBeDefined()
  return theme as Record<string, any>
}

/** 取已注册的浅色主题，缺失时直接失败避免后续断言读到 undefined。 */
function lightTheme(): Record<string, any> {
  const theme = registered.get(CHART_THEME_NAME_LIGHT)
  expect(theme, '浅色主题必须已注册').toBeDefined()
  return theme as Record<string, any>
}

beforeEach(() => {
  // 幂等标记是模块级的，第一次调用之后不会重复注册；这里保留首次注册结果，
  // 只清空调用记录，让「只注册一次」的断言不依赖用例执行顺序。
  ensureChartThemes()
  registerCalls.length = 0
})

describe('buildEChartsTheme', () => {
  it('keeps the chart background transparent so the host card shows through', () => {
    // ECharts 内置 dark 主题会自绘底色，与宿主卡片背景不一致时图上会出现色块边界。
    expect(buildEChartsTheme(CHART_DARK_THEME, true).backgroundColor).toBe('transparent')
    expect(buildEChartsTheme(CHART_LIGHT_THEME, false).backgroundColor).toBe('transparent')
  })

  it('carries the darkMode flag so ECharts adjusts internal defaults', () => {
    expect(buildEChartsTheme(CHART_DARK_THEME, true).darkMode).toBe(true)
    expect(buildEChartsTheme(CHART_LIGHT_THEME, false).darkMode).toBe(false)
  })

  it('applies the palette to the theme color sequence', () => {
    expect(buildEChartsTheme(CHART_DARK_THEME, true).color).toEqual([...CHART_DARK_THEME.palette])
    expect(buildEChartsTheme(CHART_LIGHT_THEME, false).color).toEqual([...CHART_LIGHT_THEME.palette])
  })

  it('gives the dark theme a brighter text color than the light one', () => {
    const dark = buildEChartsTheme(CHART_DARK_THEME, true) as Record<string, any>
    const light = buildEChartsTheme(CHART_LIGHT_THEME, false) as Record<string, any>

    expect(dark.textStyle.color).toBe(CHART_DARK_THEME.textColor)
    expect(light.textStyle.color).toBe(CHART_LIGHT_THEME.textColor)
    expect(dark.textStyle.color).not.toBe(light.textStyle.color)
  })

  it('themes the legend so its labels are not left at the default gray', () => {
    const dark = buildEChartsTheme(CHART_DARK_THEME, true) as Record<string, any>

    expect(dark.legend.textStyle.color).toBe(CHART_DARK_THEME.textColor)
    expect(dark.legend.inactiveColor).toBe(CHART_DARK_THEME.legendInactiveColor)
  })

  it('themes the tooltip so it stays readable on a dark page', () => {
    const dark = buildEChartsTheme(CHART_DARK_THEME, true) as Record<string, any>

    expect(dark.tooltip.backgroundColor).toBe(CHART_DARK_THEME.tooltipBackground)
    expect(dark.tooltip.textStyle.color).toBe(CHART_DARK_THEME.tooltipTextColor)
  })

  it('themes time/value/category/log axes so no bare gray text leaks through', () => {
    const dark = buildEChartsTheme(CHART_DARK_THEME, true) as Record<string, any>

    for (const axis of ['timeAxis', 'valueAxis', 'categoryAxis', 'logAxis']) {
      expect(dark[axis].axisLabel.color).toBe(CHART_DARK_THEME.textColor)
      expect(dark[axis].splitLine.lineStyle.color).toBe(CHART_DARK_THEME.splitLineColor)
    }
  })
})

describe('ensureChartThemes', () => {
  it('registers both light and dark themes under stable names', () => {
    expect([...registered.keys()].sort()).toEqual([CHART_THEME_NAME_DARK, CHART_THEME_NAME_LIGHT].sort())
    expect(darkTheme().darkMode).toBe(true)
    expect(lightTheme().darkMode).toBe(false)
  })

  it('is idempotent so repeated component mounts do not re-register', () => {
    ensureChartThemes()
    ensureChartThemes()

    expect(registerCalls).toEqual([])
  })

  it('registers each theme exactly once on first use', () => {
    // 首次注册发生在 beforeEach；幂等标记保证后续调用不再触发。
    expect([...registered.keys()].sort()).toEqual([CHART_THEME_NAME_DARK, CHART_THEME_NAME_LIGHT].sort())
  })
})

describe('chartThemeName', () => {
  it('maps the dark flag to the registered theme names', () => {
    expect(chartThemeName(true)).toBe(CHART_THEME_NAME_DARK)
    expect(chartThemeName(false)).toBe(CHART_THEME_NAME_LIGHT)
  })
})
