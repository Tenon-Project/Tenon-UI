import { beforeEach, describe, expect, it } from 'vitest'
import { authenticationRevision, tokenStorage } from '@/shared/auth/tokenStorage'
import http, { getRefreshTokenPair } from '@/shared/api/http'
import { AxiosError } from 'axios'
import { flushPromises } from '@vue/test-utils'

const SESSION_ACCESS = 'session.access.signature'
const SESSION_REFRESH = 'session.refresh.signature'
const PERSISTENT_ACCESS = 'persistent.access.signature'
const PERSISTENT_REFRESH = 'persistent.refresh.signature'

describe('token storage security boundaries', () => {
  it.each(['business', 'gateway', 'malformed', 'replay', 'revoked'])('handles %s without conflating request and session errors', async scenario => {
    tokenStorage.setTokens(SESSION_ACCESS, SESSION_REFRESH, false)
    const adapter = http.defaults.adapter
    let requests = 0
    http.defaults.adapter = async config => {
      requests++
      const response = (data: unknown, status = 200) => ({ data, status, statusText: String(status), headers: {}, config })
      if (config.url?.includes('/auth/refresh')) {
        if (scenario === 'malformed') return response({ status: 1, data: {} })
        if (scenario === 'replay') return response({ status: 1, data: { access: PERSISTENT_ACCESS, refresh: PERSISTENT_REFRESH } })
        const code = scenario === 'revoked' ? 'REFRESH_TOKEN_REVOKED' : 'UPSTREAM_ERROR'
        throw new AxiosError('refresh', 'ERR_BAD_REQUEST', config, undefined, response({ code }, 401))
      }
      const code = scenario === 'business' ? 'INVALID_CREDENTIALS' : 'TOKEN_EXPIRED'
      throw new AxiosError('request', 'ERR_BAD_REQUEST', config, undefined, response({ code }, 401))
    }
    try {
      await expect(http.get('/fixture')).rejects.toBeDefined()
      expect(requests).toBe(scenario === 'business' ? 1 : scenario === 'replay' ? 3 : 2)
      expect(tokenStorage.getAccess()).toBe(scenario === 'revoked' ? null : scenario === 'replay' ? PERSISTENT_ACCESS : SESSION_ACCESS)
    } finally { http.defaults.adapter = adapter; tokenStorage.clear() }
  })
  it('keeps the authentication session stable during automatic token renewal', () => {
    tokenStorage.setTokens(SESSION_ACCESS, SESSION_REFRESH, false)
    const revision = authenticationRevision.value, sessionId = sessionStorage.getItem('authSessionId')
    tokenStorage.setTokens('renewed.access.signature', 'renewed.refresh.signature', undefined, { renewal: true })
    expect(authenticationRevision.value).toBe(revision)
    expect(sessionStorage.getItem('authSessionId')).toBe(sessionId)
    tokenStorage.setTokens(SESSION_ACCESS, SESSION_REFRESH, false)
    expect(authenticationRevision.value).toBeGreaterThan(revision)
    expect(sessionStorage.getItem('authSessionId')).not.toBe(sessionId)
  })
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('uses session-scoped tokens unless remember me is explicitly selected', () => {
    tokenStorage.setTokens(SESSION_ACCESS, SESSION_REFRESH, false)

    expect(sessionStorage.getItem('accessToken')).toBe(SESSION_ACCESS)
    expect(sessionStorage.getItem('refreshToken')).toBe(SESSION_REFRESH)
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
  })

  it('does not trust local tokens unless persistent mode was explicitly selected', () => {
    localStorage.setItem('accessToken', 'untrusted-local-token')
    localStorage.setItem('refreshToken', 'untrusted-local-refresh')

    expect(tokenStorage.getAccess()).toBeNull()
    expect(tokenStorage.getRefresh()).toBeNull()
  })

  it('clears persistent remembered credentials on logout/session invalidation', () => {
    tokenStorage.setTokens(PERSISTENT_ACCESS, PERSISTENT_REFRESH, true)
    tokenStorage.setLoginStatus('true')

    tokenStorage.clear()

    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
    expect(localStorage.getItem('loginStatus')).toBeNull()
    expect(localStorage.getItem('authStorageMode')).toBeNull()
    expect(sessionStorage.getItem('accessToken')).toBeNull()
  })
})

describe('HTTP authentication session boundaries', () => {
  it('detects a completed external authentication change even before its storage event is delivered', async () => {
    tokenStorage.clear()
    const adapter = http.defaults.adapter
    let release!: () => void, started!: () => void
    const waiting = new Promise<void>(resolve => { started = resolve })
    http.defaults.adapter = config => new Promise(resolve => {
      started()
      release = () => resolve({ data: { status: 1, data: { access: 'old.access.signature', refresh: 'old.refresh.signature' } }, status: 200, statusText: 'OK', headers: {}, config })
    })
    try {
      const pending = http.post('/fixture-login', {}).catch((error: unknown) => error)
      await waiting
      const revision = authenticationRevision.value
      localStorage.setItem('authSessionEpoch', 'external-completed-session')
      expect(authenticationRevision.value).toBe(revision)
      release()
      expect(await pending).toMatchObject({ code: 'ERR_CANCELED' })
      expect(tokenStorage.getAccess()).toBeNull()
    } finally { http.defaults.adapter = adapter; tokenStorage.clear() }
  })
  it('rejects an anonymous login response after a login and logout ABA', async () => {
    tokenStorage.clear()
    const adapter = http.defaults.adapter
    let release!: () => void, started!: () => void
    const waiting = new Promise<void>(resolve => { started = resolve })
    http.defaults.adapter = config => new Promise(resolve => {
      started()
      release = () => resolve({ data: { status: 1, data: { access: 'old.access.signature', refresh: 'old.refresh.signature' } }, status: 200, statusText: 'OK', headers: {}, config })
    })
    try {
      const pending = http.post('/fixture-login', {}).then(response => {
        const pair = getRefreshTokenPair(response)
        if (pair) tokenStorage.setTokens(pair.access, pair.refresh, false)
        return response
      }).catch((error: unknown) => error)
      await waiting
      tokenStorage.setTokens('new.access.signature', 'new.refresh.signature', false)
      tokenStorage.clear()
      const revision = authenticationRevision.value
      release()
      expect(await pending).toMatchObject({ code: 'ERR_CANCELED' })
      expect(tokenStorage.getAccess()).toBeNull(); expect(authenticationRevision.value).toBe(revision)
    } finally { http.defaults.adapter = adapter; tokenStorage.clear() }
  })
  it.each([
    ['login', 'success'], ['login', 'failure'], ['logout', 'success'], ['logout', 'failure'],
  ] as const)('does not apply an old refresh or retry its waiting writes after %s and late %s', async (transition, outcome) => {
    tokenStorage.setTokens('old.access.signature', 'old.refresh.signature', false)
    const adapter = http.defaults.adapter
    let release!: () => void, started!: () => void
    const refreshing = new Promise<void>(resolve => { started = resolve })
    const writes: string[] = []
    http.defaults.adapter = async config => {
      const response = (data: unknown, status = 200) => ({ data, status, statusText: String(status), headers: {}, config })
      if (config.url?.includes('/auth/refresh')) {
        started()
        return new Promise((resolve, reject) => { release = () => {
          if (outcome === 'success') resolve(response({ status: 1, data: { access: 'old-renewed.access.signature', refresh: 'old-renewed.refresh.signature' } }))
          else reject(new AxiosError('revoked', 'ERR_BAD_REQUEST', config, undefined, response({ code: 'REFRESH_TOKEN_REVOKED' }, 401)))
        } })
      }
      writes.push(config.url || '')
      throw new AxiosError('expired', 'ERR_BAD_REQUEST', config, undefined, response({ code: 'TOKEN_EXPIRED' }, 401))
    }
    try {
      const one = http.post('/fixture-one', {}).catch((error: unknown) => error)
      const two = http.post('/fixture-two', {}).catch((error: unknown) => error)
      await refreshing; await flushPromises()
      if (transition === 'login') tokenStorage.setTokens('new.access.signature', 'new.refresh.signature', false)
      else tokenStorage.clear()
      const session = tokenStorage.getSessionId(), revision = authenticationRevision.value
      release()
      expect(await one).toMatchObject({ code: 'ERR_CANCELED' })
      expect(await two).toMatchObject({ code: 'ERR_CANCELED' })
      expect(writes).toEqual(['/fixture-one', '/fixture-two'])
      expect(tokenStorage.getAccess()).toBe(transition === 'login' ? 'new.access.signature' : null)
      expect(tokenStorage.getSessionId()).toBe(session)
      expect(authenticationRevision.value).toBe(revision)
    } finally { http.defaults.adapter = adapter; tokenStorage.clear() }
  })
  it('renews an expired POST without changing authentication generation or cancelling its retry', async () => {
    tokenStorage.setTokens('initial.access.signature', 'initial.refresh.signature', false)
    const revision = authenticationRevision.value, adapter = http.defaults.adapter
    const controller = new AbortController()
    let attempts = 0
    http.defaults.adapter = async config => {
      const response = (data: unknown, status = 200) => ({ data, status, statusText: String(status), headers: {}, config })
      if (config.url?.includes('/auth/refresh')) return response({ status: 1, data: { access: 'renewed.access.signature', refresh: 'renewed.refresh.signature' } })
      attempts++
      if (attempts === 1) throw new AxiosError('expired', 'ERR_BAD_REQUEST', config, undefined, response({ code: 'TOKEN_EXPIRED' }, 401))
      expect(config.signal?.aborted).toBe(false)
      return response({ status: 1, data: { saved: true } })
    }
    try {
      await expect(http.post('/fixture-write', {}, { signal: controller.signal })).resolves.toMatchObject({ data: { saved: true } })
      expect(attempts).toBe(2); expect(authenticationRevision.value).toBe(revision); expect(controller.signal.aborted).toBe(false)
    } finally { http.defaults.adapter = adapter; tokenStorage.clear() }
  })
})
