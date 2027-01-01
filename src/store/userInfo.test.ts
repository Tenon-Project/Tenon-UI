import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { AxiosHeaders } from 'axios'

// tokenStorage 会拒绝格式非法的 token，登录测试需使用
// JWT 形式（header.payload.signature）的 access/refresh 值。
function makeJwt(subject: string): string {
  const enc = (obj: Record<string, unknown>) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const header = enc({ alg: 'HS512', typ: 'JWT' })
  const payload = enc({ sub: subject })
  return `${header}.${payload}.sig`
}

vi.mock('@/shared/api/http', () => ({
  default: { get: vi.fn() },
}))

vi.mock('@/shared/api/users', () => ({
  getInfoApi: vi.fn(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showWarning: vi.fn(), showApiErrorMsg: vi.fn() },
}))

const { mockGetPublicKey, mockEncryptPassword, mockLoopbackPlaintextLogin } = vi.hoisted(() => ({
  mockGetPublicKey: vi.fn().mockResolvedValue('test-key'),
  mockEncryptPassword: vi.fn().mockResolvedValue('encrypted'),
  mockLoopbackPlaintextLogin: vi.fn().mockReturnValue(false),
}))

vi.mock('@/scripts/utils/pqcEncrypt', () => ({
  default: {
    getPublicKey: mockGetPublicKey,
    encryptPassword: mockEncryptPassword,
    canUseLoopbackPlaintextLogin: mockLoopbackPlaintextLogin,
  },
}))

vi.mock('@/shared/api/auth', () => ({
  loginApi: vi.fn(),
  logoutApi: vi.fn(),
  getStatusApi: vi.fn(),
}))

vi.mock('@/i18n', () => ({
  default: {
    global: { t: (key: string) => key },
  },
  i18n: {
    global: { t: (key: string) => key },
  },
}))

vi.mock('@/scripts/utils/apiMessage', () => ({
  getApiMessage: vi.fn(() => 'mocked message'),
}))

import { useUserStore } from './userInfo'

describe('userInfo store', () => {
  it('does not apply a profile response belonging to an obsolete authentication generation', async () => {
    const { getInfoApi } = await import('@/shared/api/users')
    vi.mocked(getInfoApi).mockResolvedValue({ data: { id: 2, userName: 'new-reader', permissions: [] }, status: 200, statusText: 'OK', headers: {}, config: { headers: new AxiosHeaders() } })
    const store = useUserStore()
    store.$patch({ id: 1, permissions: ['all'], init: true })
    await store.getUserInfo(() => false)
    expect(store.id).toBe(1); expect(store.permissions).toEqual(['all'])
    await store.getUserInfo(() => true)
    expect(store.id).toBe(2); expect(store.permissions).toEqual([])
  })
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    sessionStorage.clear()
    localStorage.clear()
    mockLoopbackPlaintextLogin.mockReturnValue(false)
  })

  it('has correct initial state', () => {
    const store = useUserStore()
    expect(store.init).toBe(false)
    expect(store.userName).toBeNull()
    expect(store.avatar).toBeNull()
    expect(store.email).toBeNull()
    expect(store.permissions).toEqual([])
  })

  it('check_user_permission returns false with no permissions', () => {
    const store = useUserStore()
    expect(store.check_user_permission('admin')).toBe(false)
  })

  it('check_user_permission returns true for "*" wildcard permission and respects negation', () => {
    const store = useUserStore()
    store.$patch({
      permissions: ['*'],
      permissionSnapshot: {
        user_id: 1,
        is_superuser: false,
        max_weight: 500,
        memberships: [],
        earliest_expiry_ts: null,
        rules: [
          {
            node: '*',
            value: true,
            source_type: 'group',
            source_group_id: 1,
            source_group_key: 'admin',
            source_group_name: 'Admin',
            weight: 500,
            depth: 0,
            inheritance_chain: ['admin'],
            contexts: {},
            expires_at_ts: null,
          },
          {
            node: 'node.delete',
            value: false,
            source_type: 'user',
            source_group_id: null,
            source_group_key: '',
            source_group_name: '',
            weight: 0,
            depth: 0,
            inheritance_chain: [],
            contexts: {},
            expires_at_ts: null,
          },
        ],
      },
    })
    expect(store.check_user_permission('node.view')).toBe(true)
    expect(store.check_user_permission('node.delete')).toBe(false)
  })

  it('check_user_permission checks single permission', () => {
    const store = useUserStore()
    store.$patch({ permissions: ['admin', 'user'] })
    expect(store.check_user_permission('admin')).toBe(true)
    expect(store.check_user_permission('superadmin')).toBe(false)
  })

  it('check_user_permission checks array of permissions', () => {
    const store = useUserStore()
    store.$patch({ permissions: ['admin'] })
    expect(store.check_user_permission(['admin', 'superadmin'])).toBe(true)
    expect(store.check_user_permission(['superadmin', 'moderator'])).toBe(false)
  })

  it('logout clears session storage and resets state', async () => {
    const { logoutApi } = await import('@/shared/api/auth')
    vi.mocked(logoutApi).mockResolvedValue({} as any)

    const store = useUserStore()
    store.$patch({ userName: 'testuser' })
    sessionStorage.setItem('accessToken', makeJwt('logout-access'))
    localStorage.setItem('refreshToken', makeJwt('logout-refresh'))

    await store.logout()
    expect(store.userName).toBeNull()
    expect(sessionStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
  })

  it('does not clear a newly logged-in account when an old logout finishes', async () => {
    const { logoutApi } = await import('@/shared/api/auth')
    const { tokenStorage } = await import('@/shared/auth/tokenStorage')
    let started!: () => void, finish!: () => void
    const requestStarted = new Promise<void>(resolve => { started = resolve })
    vi.mocked(logoutApi).mockImplementationOnce(() => new Promise(resolve => {
      started()
      finish = () => resolve({} as any)
    }))
    const store = useUserStore()
    tokenStorage.setTokens(makeJwt('old-access'), makeJwt('old-refresh'), false)
    store.$patch({ userName: 'old-account', init: true })
    const pending = store.logout().catch(error => error)
    await requestStarted
    const access = makeJwt('new-access')
    tokenStorage.setTokens(access, makeJwt('new-refresh'), false)
    store.$patch({ userName: 'new-account', init: true })
    finish()
    expect(await pending).toMatchObject({ code: 'ERR_CANCELED' })
    expect(store.userName).toBe('new-account')
    expect(tokenStorage.getAccess()).toBe(access)
  })

  it('logout resolves when no userName', async () => {
    const store = useUserStore()
    await expect(store.logout()).rejects.toBeUndefined()
  })

  it('login stores tokens on success', async () => {
    const { loginApi } = await import('@/shared/api/auth')
    const access = makeJwt('access-token')
    const refresh = makeJwt('refresh-token')
    vi.mocked(loginApi).mockResolvedValue({
      data: {
        access,
        refresh,
        user: { id: 1, userName: 'test', realName: 'Test', avatar: 'avatar-hash', email: 't@t.com', enable2FA: false, roleName: 'admin', permissions: ['all'], isNewUser: false },
      },
    } as any)

    const store = useUserStore()
    await store.login('test', 'pass', null)

    expect(sessionStorage.getItem('accessToken')).toBe(access)
    expect(sessionStorage.getItem('refreshToken')).toBe(refresh)
    expect(store.init).toBe(true)
    expect(store.userName).toBe('test')
    expect(store.avatar).toBe('avatar-hash')
  })

  it('login stores tokens in local storage when remember me is enabled', async () => {
    const { loginApi } = await import('@/shared/api/auth')
    const access = makeJwt('persistent-access')
    const refresh = makeJwt('persistent-refresh')
    vi.mocked(loginApi).mockResolvedValue({
      data: {
        access,
        refresh,
        user: { id: 1, userName: 'test', realName: 'Test', email: 't@t.com', enable2FA: false, roleName: 'admin', permissions: ['all'], isNewUser: false },
      },
    } as any)

    const store = useUserStore()
    await store.login('test', 'pass', null, null, '', true)

    expect(localStorage.getItem('accessToken')).toBe(access)
    expect(localStorage.getItem('refreshToken')).toBe(refresh)
    expect(sessionStorage.getItem('accessToken')).toBeNull()
  })

  it('sends a plaintext password only for the explicitly approved localhost compatibility path', async () => {
    const { loginApi } = await import('@/shared/api/auth')
    const access = makeJwt('localhost-access')
    vi.mocked(loginApi).mockResolvedValue({
      data: {
        access,
        refresh: makeJwt('localhost-refresh'),
        user: { id: 1, userName: 'local', realName: 'Local', email: 'l@t.com', enable2FA: false, permissions: [] },
      },
    } as any)
    mockLoopbackPlaintextLogin.mockReturnValue(true)

    await useUserStore().login('local', 'only-localhost', null)

    expect(loginApi).toHaveBeenCalledWith(expect.objectContaining({
      username: 'local',
      password: 'only-localhost',
      device_name: expect.any(String),
    }))
    expect(vi.mocked(loginApi).mock.calls.at(-1)?.[0]).not.toHaveProperty('encrypted_password')
    expect(mockGetPublicKey).not.toHaveBeenCalled()
    expect(mockEncryptPassword).not.toHaveBeenCalled()
  })

  it('login does not log expected credential failures as console errors', async () => {
    const { loginApi } = await import('@/shared/api/auth')
    vi.mocked(loginApi).mockRejectedValueOnce({
      response: {
        status: 401,
        data: {
          code: 'AUTH_FAILED',
        },
      },
    } as any)

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = useUserStore()

    await expect(store.login('test', 'wrong', null)).rejects.toMatchObject({
      response: {
        status: 401,
      },
    })
    expect(consoleErrorSpy).not.toHaveBeenCalled()

    consoleErrorSpy.mockRestore()
  })

  it.each(['network', 'profile', 'malformed'])('keeps login state on %s failure without granting access', async scenario => {
    const { getStatusApi } = await import('@/shared/api/auth')
    const { getInfoApi } = await import('@/shared/api/users')
    const store = useUserStore()
    sessionStorage.setItem('accessToken', makeJwt('session'))
    sessionStorage.setItem('loginStatus', 'true')
    if (scenario === 'network') vi.mocked(getStatusApi).mockRejectedValueOnce(new Error('offline'))
    else vi.mocked(getStatusApi).mockResolvedValueOnce({ data: scenario === 'profile' ? { authenticated: true } : {} } as any)
    if (scenario === 'profile') vi.mocked(getInfoApi).mockRejectedValueOnce({ response: { status: 401 } })
    await expect(store.login_status()).rejects.toBeDefined()
    expect(sessionStorage.getItem('loginStatus')).toBe('true')
    expect(store.init).toBe(false)
  })

  it('login_status returns false when no token', async () => {
    const store = useUserStore()
    const result = await store.login_status()
    expect(result).toBe(false)
    expect(sessionStorage.getItem('loginStatus')).toBe('false')
  })

  it('hydrates persisted sessions before dynamic permission checks', async () => {
    const { getStatusApi } = await import('@/shared/api/auth')
    const { getInfoApi } = await import('@/shared/api/users')
    const persistedPermission = 'plugin.sample.project.read'
    vi.mocked(getStatusApi).mockResolvedValue({ data: { authenticated: true } } as any)
    vi.mocked(getInfoApi).mockResolvedValue({
      data: {
        id: 42,
        userName: 'persisted-user',
        realName: 'Persisted User',
        email: 'persisted@example.test',
        enable2FA: false,
        permissions: [persistedPermission],
        roleIds: [21],
        isNewUser: false,
      },
    } as any)

    const store = useUserStore()
    store.$patch({ userName: 'persisted-user' })
    sessionStorage.setItem('accessToken', makeJwt('persisted-access'))
    sessionStorage.setItem('loginStatus', 'true')

    await expect(store.login_status()).resolves.toBe(true)
    expect(getInfoApi).toHaveBeenCalledOnce()
    expect(store.init).toBe(true)
    expect(store.check_user_permission(persistedPermission)).toBe(true)
  })

  it('getUserInfo does not log expected auth failures', async () => {
    const { getInfoApi } = await import('@/shared/api/users')
    vi.mocked(getInfoApi).mockRejectedValueOnce({
      response: {
        status: 403,
        data: {
          code: 'TOKEN_MISSING',
        },
      },
    } as any)

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = useUserStore()

    await expect(store.getUserInfo()).rejects.toMatchObject({
      response: {
        status: 403,
      },
    })
    expect(consoleErrorSpy).not.toHaveBeenCalled()

    consoleErrorSpy.mockRestore()
  })
})
