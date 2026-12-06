import { beforeEach, describe, expect, it } from 'vitest'
import { tokenStorage } from './tokenStorage'

// tokenStorage 现在会拒绝格式非法的 token，因此测试统一构造合法的
// base64url JWT（header.payload.signature），验证真实存储行为而不是用普通字符串。
function makeJwt(subject: string): string {
  const enc = (obj: Record<string, unknown>) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const header = enc({ alg: 'HS256', typ: 'JWT' })
  const payload = enc({ sub: subject })
  return `${header}.${payload}.sig`
}

const ACCESS_SESSION = makeJwt('access-session')
const REFRESH_SESSION = makeJwt('refresh-session')
const ACCESS_LOCAL = makeJwt('access-local')
const REFRESH_LOCAL = makeJwt('refresh-local')
const ACCESS_NEXT = makeJwt('access-next')
const REFRESH_NEXT = makeJwt('refresh-next')

describe('tokenStorage', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('stores tokens in session storage by default', () => {
    tokenStorage.setTokens(ACCESS_SESSION, REFRESH_SESSION)

    expect(tokenStorage.getAccess()).toBe(ACCESS_SESSION)
    expect(tokenStorage.getRefresh()).toBe(REFRESH_SESSION)
    expect(sessionStorage.getItem('accessToken')).toBe(ACCESS_SESSION)
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(tokenStorage.isPersistent()).toBe(false)
  })

  it('stores tokens in local storage when remember me is enabled', () => {
    tokenStorage.setTokens(ACCESS_LOCAL, REFRESH_LOCAL, true)

    expect(tokenStorage.getAccess()).toBe(ACCESS_LOCAL)
    expect(tokenStorage.getRefresh()).toBe(REFRESH_LOCAL)
    expect(localStorage.getItem('accessToken')).toBe(ACCESS_LOCAL)
    expect(sessionStorage.getItem('accessToken')).toBeNull()
    expect(tokenStorage.isPersistent()).toBe(true)
  })

  it('rotates refreshed tokens in the existing storage mode', () => {
    tokenStorage.setTokens(ACCESS_LOCAL, REFRESH_LOCAL, true)
    tokenStorage.setTokens(ACCESS_NEXT, REFRESH_NEXT)

    expect(localStorage.getItem('accessToken')).toBe(ACCESS_NEXT)
    expect(localStorage.getItem('refreshToken')).toBe(REFRESH_NEXT)
    expect(sessionStorage.getItem('accessToken')).toBeNull()
  })

  it('clears both storage backends', () => {
    sessionStorage.setItem('accessToken', ACCESS_SESSION)
    sessionStorage.setItem('loginStatus', 'true')
    localStorage.setItem('accessToken', ACCESS_LOCAL)
    localStorage.setItem('refreshToken', REFRESH_LOCAL)
    localStorage.setItem('authStorageMode', 'persistent')

    tokenStorage.clear()

    expect(tokenStorage.getAccess()).toBeNull()
    expect(sessionStorage.getItem('loginStatus')).toBeNull()
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('authStorageMode')).toBeNull()
  })

  it('does not accept persistent tokens without explicit remember-me mode', () => {
    localStorage.setItem('accessToken', ACCESS_LOCAL)
    localStorage.setItem('refreshToken', REFRESH_LOCAL)

    expect(tokenStorage.getAccess()).toBeNull()
    expect(tokenStorage.getRefresh()).toBeNull()
  })
})
