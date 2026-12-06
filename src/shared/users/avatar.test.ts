import { describe, expect, it } from 'vitest'
import { generatedAvatarDataUrl, generatedAvatarStyle, normalizeAvatarImage, resolveAvatarImage } from './avatar'

describe('generated user avatar helpers', () => {
  it('generates a stable data URL for the same user seed', () => {
    const first = generatedAvatarDataUrl('admin')
    const second = generatedAvatarDataUrl('admin')

    expect(first).toBe(second)
    expect(first).toContain('data:image/svg+xml')
    const svg = decodeURIComponent(first.split(',')[1] ?? '')
    expect(svg).toContain('viewBox="0 0 420 420"')
    expect(svg).toContain('<rect width="420" height="420" fill="#fff"/>')
    expect(svg).toContain('width="70"')
    expect(svg).not.toContain('rx=')
  })

  it('uses only directly displayable avatar sources', () => {
    expect(resolveAvatarImage('admin', 'https://example.test/avatar.png')).toBe('https://example.test/avatar.png')
    expect(normalizeAvatarImage('not-a-browser-url-hash')).toBe('')
    expect(resolveAvatarImage('admin', 'not-a-browser-url-hash')).toContain('data:image/svg+xml')
  })

  it('uses a white background for generated avatar containers', () => {
    const style = generatedAvatarStyle('admin')

    expect(style.backgroundImage).toContain('data:image/svg+xml')
    expect(style.backgroundColor).toBe('#fff')
  })
})
