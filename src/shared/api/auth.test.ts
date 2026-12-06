import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockPost, mockGet } = vi.hoisted(() => ({
  mockPost: vi.fn(),
  mockGet: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    post: mockPost,
    get: mockGet,
  },
}))

import {
  loginApi,
  logoutApi,
  refreshTokenApi,
  getStatusApi,
  getPublicKeyApi,
  getLoginCaptchaChallengeApi,
  getOAuth2LoginMethodsApi,
  getPluginLoginMethodsApi,
  getOAuth2TwoFactorStateApi,
  verifyOAuth2TwoFactorApi,
  createWsTicketApi,
  createDownloadTicketApi,
  requestPasswordResetApi,
  resetForgotPasswordApi,
} from './auth'

describe('auth API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loginApi sends POST with payload', async () => {
    mockPost.mockResolvedValue({ data: { access: 'token' } })
    const payload = { username: 'user', encrypted_password: 'enc' }
    const result = await loginApi(payload)
    expect(mockPost).toHaveBeenCalledWith('/api/auth/login', payload)
    expect(result.data.access).toBe('token')
  })

  it('logoutApi sends POST to logout endpoint', async () => {
    mockPost.mockResolvedValue({ data: {} })
    await logoutApi()
    expect(mockPost).toHaveBeenCalledWith('/api/auth/logout')
  })

  it('refreshTokenApi sends POST with refresh token', async () => {
    mockPost.mockResolvedValue({ data: { access: 'new-token' } })
    const result = await refreshTokenApi('refresh-token')
    expect(mockPost).toHaveBeenCalledWith('/api/auth/refresh', { refresh: 'refresh-token' })
    expect(result.data.access).toBe('new-token')
  })

  it('getStatusApi sends GET to status endpoint', async () => {
    mockGet.mockResolvedValue({ data: { authenticated: true } })
    const result = await getStatusApi()
    expect(mockGet).toHaveBeenCalledWith('/api/auth/status')
    expect(result.data.authenticated).toBe(true)
  })

  it('getPublicKeyApi sends GET to public-key endpoint', async () => {
    mockGet.mockResolvedValue({ data: { public_key: 'key' } })
    const result = await getPublicKeyApi()
    expect(mockGet).toHaveBeenCalledWith('/api/auth/public-key')
    expect(result.data.public_key).toBe('key')
  })

  it('getLoginCaptchaChallengeApi sends GET to auth captcha endpoint', async () => {
    mockGet.mockResolvedValue({ data: { id: 'captcha' } })
    await getLoginCaptchaChallengeApi('admin')
    expect(mockGet).toHaveBeenCalledWith('/api/auth/captcha/challenge', {
      params: { username: 'admin' },
    })
  })

  it('loads OAuth2 and plugin login methods from their public endpoints', async () => {
    mockGet.mockResolvedValue({ data: [] })

    await getOAuth2LoginMethodsApi({ lang: 'zh-CN' })
    await getPluginLoginMethodsApi({ lang: 'zh-CN' })

    expect(mockGet).toHaveBeenNthCalledWith(1, '/api/oauth2/login-methods', {
      params: { lang: 'zh-CN' },
    })
    expect(mockGet).toHaveBeenNthCalledWith(2, '/api/plugins/login-methods', {
      params: { lang: 'zh-CN' },
    })
  })

  it('wraps OAuth2 two-factor state and verify endpoints', async () => {
    mockPost.mockResolvedValue({ data: {} })

    await getOAuth2TwoFactorStateApi('pending-ticket')
    await verifyOAuth2TwoFactorApi('pending-ticket', '123456', 'totp')

    expect(mockPost).toHaveBeenNthCalledWith(1, '/api/oauth2/two-factor/state', {
      ticket: 'pending-ticket',
    })
    expect(mockPost).toHaveBeenNthCalledWith(2, '/api/oauth2/two-factor/verify', {
      ticket: 'pending-ticket',
      code: '123456',
      method: 'totp',
    })
  })

  it('createWsTicketApi sends POST to ws-ticket endpoint', async () => {
    mockPost.mockResolvedValue({ data: { ticket: 'ws-ticket' } })
    await createWsTicketApi({ path: '/api/messages/stream/sse' })
    expect(mockPost).toHaveBeenCalledWith('/api/auth/ws-ticket', { path: '/api/messages/stream/sse' })
  })

  it('createDownloadTicketApi sends POST to download-ticket endpoint', async () => {
    mockPost.mockResolvedValue({ data: { ticket: 'dl-ticket' } })
    await createDownloadTicketApi()
    expect(mockPost).toHaveBeenCalledWith('/api/auth/download-ticket')
  })

  it('requestPasswordResetApi submits real name, email and captcha payload', async () => {
    mockPost.mockResolvedValue({ data: {} })
    await requestPasswordResetApi('张三', 'zhangsan@example.com', {
      provider: 'traditional',
      challenge_id: 'captcha-id',
      answer: 'abcd',
    })
    expect(mockPost).toHaveBeenCalledWith('/api/auth/password-reset/request', {
      realName: '张三',
      email: 'zhangsan@example.com',
      captcha: {
        provider: 'traditional',
        challenge_id: 'captcha-id',
        answer: 'abcd',
      },
    })
  })

  it('resetForgotPasswordApi submits username, email code and new password', async () => {
    mockPost.mockResolvedValue({ data: {} })

    await resetForgotPasswordApi('zhangsan', '123456', 'NewPass123')

    expect(mockPost).toHaveBeenCalledWith('/api/auth/forgot-password/reset', {
      username: 'zhangsan',
      code: '123456',
      new_password: 'NewPass123',
    })
  })
})
