import { describe, expect, it } from 'vitest'

import { safeHttpUrl, safeInternalRedirect,loginRedirectParts,restoreInternalRedirect } from './safeNavigation'

describe('safe navigation values', () => {
  it('allows only explicit HTTP(S) URLs for externally supplied navigation', () => {
    expect(safeHttpUrl('https://downloads.example/artifact?ticket=1')).toBe('https://downloads.example/artifact?ticket=1')
    expect(safeHttpUrl('http://127.0.0.1:9000/object')).toBe('http://127.0.0.1:9000/object')
    expect(safeHttpUrl('//evil.example/path')).toBeNull()
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull()
    expect(safeHttpUrl('data:text/html,test')).toBeNull()
    expect(safeHttpUrl('/relative/path')).toBeNull()
  })

  it('keeps post-auth redirects within the current application', () => {
    expect(safeInternalRedirect('/nodes?tab=overview')).toBe('/nodes?tab=overview')
    expect(safeInternalRedirect('//evil.example')).toBeNull()
    expect(safeInternalRedirect('/\\evil.example')).toBeNull()
    expect(safeInternalRedirect('https://evil.example')).toBeNull()
  })
})

it('登录跳转将能力片段保留在 hash，查询参数中没有凭证',()=>{
  const original='/agent/share/public-id?view=compact#private-capability'
  const parts=loginRedirectParts(original)
  expect(parts.redirect).toBe('/agent/share/public-id?view=compact')
  expect(parts.redirect).not.toContain('private-capability')
  expect(parts.hash).toBe('#private-capability')
  expect(restoreInternalRedirect(parts.redirect,parts.hash)).toBe(original)
  expect(loginRedirectParts('//evil.example/#private')).toEqual({redirect:'/',hash:''})
  expect(restoreInternalRedirect('https://evil.example','#private')).toBeNull()
})

