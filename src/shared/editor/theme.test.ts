import { describe, expect, it } from 'vitest'
import { buildMonacoTheme, readThemePalette, rgbTripletToHex, themeNameFor } from '@/shared/editor/theme'

describe('rgbTripletToHex', () => {
  it('转换空格分隔的三元组', () => {
    expect(rgbTripletToHex('255 255 255', '#000000')).toBe('#ffffff')
    expect(rgbTripletToHex('24 103 192', '#000000')).toBe('#1867c0')
  })

  it('转换逗号分隔的三元组', () => {
    // 18 103 192 十进制 → 0x12 0x67 0xc0
    expect(rgbTripletToHex('18, 103, 192', '#000000')).toBe('#1267c0')
    expect(rgbTripletToHex('24, 103, 192', '#000000')).toBe('#1867c0')
  })

  it('保留已是十六进制的值', () => {
    expect(rgbTripletToHex('#abcdef', '#000000')).toBe('#abcdef')
  })

  it('非法值回退', () => {
    expect(rgbTripletToHex('', '#123456')).toBe('#123456')
    expect(rgbTripletToHex('1 2', '#123456')).toBe('#123456')
    expect(rgbTripletToHex('300 0 0', '#123456')).toBe('#123456')
    expect(rgbTripletToHex('a b c', '#123456')).toBe('#123456')
  })

  it('四舍五入小数通道', () => {
    expect(rgbTripletToHex('127.6 0 255', '#000000')).toBe('#8000ff')
  })
})

describe('themeNameFor', () => {
  it('按明暗返回主题名', () => {
    expect(themeNameFor(true)).toBe('tenon-dark')
    expect(themeNameFor(false)).toBe('tenon-light')
  })
})

describe('readThemePalette', () => {
  it('无 document 时返回回退配色', () => {
    const palette = readThemePalette(true)
    expect(palette.surface).toMatch(/^#/)
    expect(Object.keys(palette).sort()).toEqual(
      ['error', 'onSurface', 'outline', 'primary', 'surface', 'surfaceVariant'].sort(),
    )
  })
})

describe('buildMonacoTheme', () => {
  it('亮色主题使用 vs base 且带语义色', () => {
    const theme = buildMonacoTheme(false)
    expect(theme.base).toBe('vs')
    expect(theme.inherit).toBe(true)
    expect(theme.colors['editor.background']).toMatch(/^#/)
    expect(theme.colors['editorError.foreground']).toMatch(/^#/)
    expect(theme.rules.some((rule) => rule.token === 'keyword')).toBe(true)
  })

  it('暗色主题使用 vs-dark base', () => {
    const theme = buildMonacoTheme(true)
    expect(theme.base).toBe('vs-dark')
  })

  it('token 颜色不带井号前缀', () => {
    const theme = buildMonacoTheme(false)
    for (const rule of theme.rules) {
      if (rule.foreground) expect(rule.foreground.startsWith('#')).toBe(false)
    }
  })
})
