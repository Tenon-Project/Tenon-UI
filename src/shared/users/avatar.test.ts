import { describe, expect, it } from 'vitest'
import { generatedAvatarDataUrl, generatedAvatarStyle, normalizeAvatarImage, resolveAvatarImage, resolveAvatarSeed } from './avatar'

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

  describe('resolveAvatarSeed', () => {
    it('prefers username over realName and id so the same user maps to one avatar', () => {
      const seed = resolveAvatarSeed({ id: 1, username: 'admin', userName: 'admin', realName: '系统管理员', email: 'admin@example.test' })
      expect(seed).toBe('admin')
    })

    it('accepts the userName/realName aliases used by the host user store', () => {
      expect(resolveAvatarSeed({ userName: 'ops_user', realName: '运维' })).toBe('ops_user')
      expect(resolveAvatarSeed({ real_name: '值班' })).toBe('值班')
    })

    it('falls back through realName, email, then id when username is absent', () => {
      expect(resolveAvatarSeed({ realName: '值班', email: 'duty@example.test', id: 7 })).toBe('值班')
      expect(resolveAvatarSeed({ email: 'duty@example.test', id: 7 })).toBe('duty@example.test')
      expect(resolveAvatarSeed({ id: 7 })).toBe('7')
    })

    it('trims surrounding whitespace and falls back to the shared default when nothing is present', () => {
      expect(resolveAvatarSeed({ username: '  padded  ' })).toBe('padded')
      expect(resolveAvatarSeed({})).toBe('tenon-user')
      expect(resolveAvatarSeed({ username: '', realName: null, email: undefined, id: 0 })).toBe('tenon-user')
    })

    it('produces the same image as the top bar and plugin identity for the same user', () => {
      const hostSeed = resolveAvatarSeed({ id: 1, userName: 'admin', realName: '系统管理员', email: 'admin@example.test' })
      const pluginSeed = resolveAvatarSeed({ id: 1, username: 'admin', real_name: '系统管理员', email: 'admin@example.test' })
      expect(generatedAvatarDataUrl(hostSeed)).toBe(generatedAvatarDataUrl(pluginSeed))
    })
  })
})
