import { describe, expect, it } from 'vitest'
import vuetify from '@/plugins/vuetify'

type Rgb = [number, number, number]
function rgb(hex: string): Rgb {
  return [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)]
}
function luminance(color: Rgb): number {
  const linear = color.map(value => {
    const channel = value / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
}
function mix(foreground: Rgb, background: Rgb, opacity: number): Rgb {
  return [foreground[0] * opacity + background[0] * (1 - opacity),
    foreground[1] * opacity + background[1] * (1 - opacity),
    foreground[2] * opacity + background[2] * (1 - opacity)]
}
function contrast(foreground: Rgb, background: Rgb): number {
  const a = luminance(foreground)
  const b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe('控制台语义色文字对比度', () => {
  for (const mode of ['light', 'dark'] as const) {
    const colors = vuetify.theme.themes.value[mode].colors
    for (const semantic of ['secondary', 'success', 'warning', 'error', 'info'] as const) {
      it(`${mode}/${semantic}在页面、卡片、tonal和focus底色上保持可读`, () => {
        const foreground = rgb(colors[semantic])
        for (const surface of [colors.surface, colors.background]) {
          const base = rgb(surface)
          expect(contrast(foreground, base)).toBeGreaterThanOrEqual(4.5)
          expect(contrast(foreground, mix(foreground, base, 0.12))).toBeGreaterThanOrEqual(4.5)
          expect(contrast(foreground, mix(foreground, base, 1 - 0.88 ** 2))).toBeGreaterThanOrEqual(4.5)
        }
        expect(contrast(rgb(colors[`on-${semantic}`]), foreground)).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
  it('保留主蓝色与亮暗卡片底色', () => {
    expect(vuetify.theme.themes.value.light.colors.primary).toBe('#1867C0')
    expect(vuetify.theme.themes.value.dark.colors.primary).toBe('#9BB7D4')
    expect(vuetify.theme.themes.value.light.colors.surface).toBe('#FFFFFF')
    expect(vuetify.theme.themes.value.dark.colors.surface).toBe('#252629')
  })
})
