import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getMock, session } = vi.hoisted(() => ({
  getMock: vi.fn(),
  session: { value: 'session-a' as string | null },
}))

vi.mock('@/shared/api/http', () => ({
  default: { get: getMock },
}))

vi.mock('@/shared/auth/tokenStorage', () => ({
  tokenStorage: {
    getSessionId: () => session.value,
  },
}))

vi.mock('vue3-sfc-loader', () => ({ loadModule: vi.fn() }))

vi.mock('@/shared/plugin-sdk/index', () => ({
  createPluginSDK: vi.fn(),
  pluginSDKKey: Symbol('plugin-sdk'),
}))

vi.mock('@/shared/plugin-sdk/pluginHttpClient', () => ({
  createPluginHttpClient: vi.fn(),
}))

import {
  invalidatePluginComponentsCatalog,
  listPluginFrontendComponents,
  listPluginMenuComponents,
} from '@/shared/plugin-sdk/runtimeLoader'

describe('plugin component catalog cache scope', () => {
  beforeEach(() => {
    getMock.mockReset()
    getMock.mockResolvedValue({ data: [] })
    session.value = 'session-a'
    invalidatePluginComponentsCatalog()
  })

  it('reuses the menu catalog within one auth session', async () => {
    await listPluginMenuComponents()
    await listPluginMenuComponents()

    expect(getMock).toHaveBeenCalledTimes(1)
  })

  it('refetches the menu catalog after the auth session changes', async () => {
    await listPluginMenuComponents()
    session.value = 'session-b'
    await listPluginMenuComponents()

    expect(getMock).toHaveBeenCalledTimes(2)
  })

  it('scopes placement component caches by auth session', async () => {
    await listPluginFrontendComponents('global')
    session.value = 'session-b'
    await listPluginFrontendComponents('global')

    expect(getMock).toHaveBeenCalledTimes(2)
  })
})
