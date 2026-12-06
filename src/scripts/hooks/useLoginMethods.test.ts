import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useLoginMethods } from './useLoginMethods'

vi.mock('@/shared/api/auth', () => ({
  exchangeOAuth2LoginTicketApi: vi.fn().mockResolvedValue({
    data: {
      access: 'exchanged.access.token',
      refresh: 'exchanged.refresh.token',
    },
  }),
  getOAuth2LoginMethodsApi: vi.fn().mockResolvedValue({ data: [] }),
  getPluginLoginMethodsApi: vi.fn().mockResolvedValue({ data: [] }),
}))

vi.mock('@/i18n', () => ({
  getStoredLocale: () => 'zh-CN',
  i18n: {
    global: {
      t: (key: string) => key,
    },
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showWarning: vi.fn(),
  },
}))

describe('useLoginMethods', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('exchanges an OAuth login ticket before storing tokens', async () => {
    const { exchangeOAuth2LoginTicketApi } = await import('@/shared/api/auth')
    const router = {
      replace: vi.fn().mockResolvedValue(undefined),
    }
    const userStore = {
      getUserInfo: vi.fn().mockResolvedValue(undefined),
    }
    const route = {
      hash: '',
      query: {
        redirect: '/screen',
        oauth2_login_ticket: 'ticket-ok',
        provider: 'github',
      },
    }

    const methods = useLoginMethods({ route, router, userStore })

    await expect(methods.completeTokenLogin()).resolves.toBe(true)
    expect(exchangeOAuth2LoginTicketApi).toHaveBeenCalledWith('ticket-ok')
    expect(sessionStorage.getItem('accessToken')).toBe('exchanged.access.token')
    expect(sessionStorage.getItem('refreshToken')).toBe('exchanged.refresh.token')
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(userStore.getUserInfo).toHaveBeenCalledOnce()
    expect(router.replace).toHaveBeenCalledWith('/screen')
  })

  it('does not accept OAuth access tokens directly from URL fragments', async () => {
    const router = {
      replace: vi.fn().mockResolvedValue(undefined),
    }
    const userStore = {
      getUserInfo: vi.fn().mockResolvedValue(undefined),
    }
    const route = {
      hash: '#access=fragment-access&refresh=fragment-refresh&provider=github',
      query: {
        redirect: '/screen',
      },
    }

    const methods = useLoginMethods({ route, router, userStore })

    await expect(methods.completeTokenLogin()).resolves.toBe(false)
    expect(sessionStorage.getItem('accessToken')).toBeNull()
    expect(sessionStorage.getItem('refreshToken')).toBeNull()
    expect(userStore.getUserInfo).not.toHaveBeenCalled()
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('loads login methods only from the current data array response', async () => {
    const { getOAuth2LoginMethodsApi, getPluginLoginMethodsApi } = await import('@/shared/api/auth')
    vi.mocked(getOAuth2LoginMethodsApi).mockResolvedValueOnce({
      data: [{
        id: 'github',
        provider: 'github',
        name: 'github',
        url: '/api/oauth2/authorize?provider=github',
      }],
    } as any)
    const route = { query: { redirect: '/admin/workers/dlq' } }
    const loginMethods = useLoginMethods({ route })

    await loginMethods.loadLoginMethods()

    expect(loginMethods.methods.value).toHaveLength(1)
    expect(loginMethods.methods.value[0].name).toBe('GitHub')
    expect(getOAuth2LoginMethodsApi).toHaveBeenCalledWith({
      next: '/login?redirect=%2Fadmin%2Fworkers%2Fdlq',
      lang: 'zh-CN',
    })
    expect(getPluginLoginMethodsApi).toHaveBeenCalledWith({
      next: '/login?redirect=%2Fadmin%2Fworkers%2Fdlq',
      lang: 'zh-CN',
    })
  })

  it('merges plugin-provided login methods with OAuth2 methods', async () => {
    const { getOAuth2LoginMethodsApi, getPluginLoginMethodsApi } = await import('@/shared/api/auth')
    vi.mocked(getOAuth2LoginMethodsApi).mockResolvedValueOnce({
      data: [{
        id: 'oauth2:github',
        provider: 'github',
        name: 'github',
        url: '/api/oauth2/authorize?provider=github',
        order: 20,
      }],
    } as any)
    vi.mocked(getPluginLoginMethodsApi).mockResolvedValueOnce({
      data: [{
        id: 'plugin:sso',
        plugin_id: 'sso-plugin',
        name: 'SSO',
        url: '/api/plugins/sso/login',
        order: 10,
      }],
    } as any)

    const loginMethods = useLoginMethods({ route: { query: {} } })

    await loginMethods.loadLoginMethods()

    expect(loginMethods.methods.value.map((method) => method.id)).toEqual(['plugin:sso', 'oauth2:github'])
    expect(loginMethods.methods.value[0].pluginId).toBe('sso-plugin')
  })

  it('keeps plugin login methods available when OAuth2 login methods fail', async () => {
    const { getOAuth2LoginMethodsApi, getPluginLoginMethodsApi } = await import('@/shared/api/auth')
    vi.mocked(getOAuth2LoginMethodsApi).mockRejectedValueOnce(new Error('oauth unavailable'))
    vi.mocked(getPluginLoginMethodsApi).mockResolvedValueOnce({
      data: [{
        id: 'plugin:ldap',
        name: 'LDAP',
        url: '/api/plugins/ldap/login',
      }],
    } as any)

    const loginMethods = useLoginMethods({ route: { query: {} } })

    await loginMethods.loadLoginMethods()

    expect(loginMethods.error.value).toBeNull()
    expect(loginMethods.methods.value.map((method) => method.id)).toEqual(['plugin:ldap'])
  })

  it('does not accept the legacy methods response field', async () => {
    const { getOAuth2LoginMethodsApi } = await import('@/shared/api/auth')
    vi.mocked(getOAuth2LoginMethodsApi).mockResolvedValueOnce({
      methods: [{
        id: 'legacy',
        provider: 'github',
        name: 'Legacy',
        url: '/api/oauth2/authorize?provider=github',
      }],
    } as any)
    const loginMethods = useLoginMethods({ route: { query: {} } })

    await loginMethods.loadLoginMethods()

    expect(loginMethods.methods.value).toHaveLength(0)
  })
})
