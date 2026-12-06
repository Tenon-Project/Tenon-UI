import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  areaGradient,
  chartPalette,
  DARK_CHART_COLORS,
  getThemeColor,
  LIGHT_CHART_COLORS,
  paletteColor,
  resolveCssColor,
} from '../palette'

afterEach(() => {
  document.documentElement.style.removeProperty('--v-theme-primary')
  document.documentElement.style.removeProperty('--v-theme-error')
})

describe('chart palette', () => {
  it('resolves rgb() theme variables into concrete colors', () => {
    document.documentElement.style.setProperty('--v-theme-primary', '47, 120, 237')

    expect(resolveCssColor('rgb(var(--v-theme-primary))')).toBe('rgb(47, 120, 237)')
  })

  it('resolves rgba() theme variables keeping the requested alpha', () => {
    document.documentElement.style.setProperty('--v-theme-primary', '47, 120, 237')

    expect(resolveCssColor('rgba(var(--v-theme-primary), 0.16)')).toBe('rgba(47, 120, 237, 0.16)')
  })

  it('leaves concrete colors untouched', () => {
    expect(resolveCssColor('#ff9800')).toBe('#ff9800')
    expect(resolveCssColor('rgba(0, 229, 255, 1)')).toBe('rgba(0, 229, 255, 1)')
  })

  it('resolves every entry of a color array', () => {
    document.documentElement.style.setProperty('--v-theme-primary', '1, 2, 3')
    document.documentElement.style.setProperty('--v-theme-error', '4, 5, 6')

    expect(resolveCssColor(['rgb(var(--v-theme-primary))', 'rgb(var(--v-theme-error))']))
      .toEqual(['rgb(1, 2, 3)', 'rgb(4, 5, 6)'])
  })

  it('falls back to a default color when the theme variable is absent', () => {
    expect(getThemeColor('does-not-exist')).toBe('rgb(79, 195, 247)')
    expect(getThemeColor('does-not-exist', 0.5)).toBe('rgba(79, 195, 247, 0.5)')
  })

  it('returns a different semantic palette per theme', () => {
    expect(chartPalette(false)).toBe(LIGHT_CHART_COLORS)
    expect(chartPalette(true)).toBe(DARK_CHART_COLORS)
    expect(chartPalette(true)).not.toEqual(chartPalette(false))
  })

  it('cycles palette colors by index', () => {
    expect(paletteColor(0)).toBe(LIGHT_CHART_COLORS[0])
    expect(paletteColor(LIGHT_CHART_COLORS.length)).toBe(LIGHT_CHART_COLORS[0])
  })

  it('builds a vertical area gradient from an rgba color', () => {
    const gradient = areaGradient('rgba(0, 229, 255, 1)', 0.4, 0.05)

    expect(gradient.type).toBe('linear')
    expect(gradient.x2).toBe(0)
    expect(gradient.y2).toBe(1)
    expect(gradient.colorStops).toEqual([
      { offset: 0, color: 'rgba(0, 229, 255, 0.4)' },
      { offset: 1, color: 'rgba(0, 229, 255, 0.05)' },
    ])
  })

  it('keeps unresolvable colors intact inside the gradient', () => {
    const gradient = areaGradient('#ff9800')

    expect(gradient.colorStops[0].color).toBe('#ff9800')
  })
})

describe('chart palette DOM fallback', () => {
  it('reads theme variables from the nearest theme root', () => {
    const root = document.createElement('div')
    root.className = 'v-theme--dark'
    root.style.setProperty('--v-theme-primary', '9, 9, 9')
    document.body.appendChild(root)

    expect(getThemeColor('primary', 1, root)).toBe('rgb(9, 9, 9)')

    root.remove()
  })
})

describe('chart palette isolation', () => {
  it('does not mutate the exported palette arrays', () => {
    const before = [...LIGHT_CHART_COLORS]
    const spy = vi.fn()
    spy(paletteColor(3))
    expect(LIGHT_CHART_COLORS).toEqual(before)
  })
})
