import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const api = vi.hoisted(() => ({
  getBrowserPushConfigApi: vi.fn(), subscribeBrowserPushApi: vi.fn(), unsubscribeBrowserPushApi: vi.fn(), updateBrowserPushPreviewApi: vi.fn(),
}))
const auth = vi.hoisted(() => ({ session: 'account-a', revision: 1 }))
vi.mock('@/shared/api/message', () => api)
vi.mock('@/shared/auth/tokenStorage', () => ({
  tokenStorage: { getSessionId: () => auth.session, getAccess: () => 'token' },
  authenticationRevision: { get value() { return auth.revision } },
}))
import {
  supportsBrowserPush, browserEndpointHash, getBrowserPushConfig, enableBrowserPush, disableBrowserPush,
  prepareBrowserPushRegistration, releaseBrowserPushForLogout, setBrowserPushPreview,
} from './browserPush'

const key = 'BI' + 'A'.repeat(85)
const endpoint = 'https://fcm.googleapis.com/fcm/send/test-subscription'
function makeSubscription() {
  return {
    endpoint, options: { applicationServerKey: null },
    toJSON: () => ({ endpoint, keys: { p256dh: 'public', auth: 'secret' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  } as unknown as PushSubscription & { unsubscribe: ReturnType<typeof vi.fn> }
}
const registration = (subscription: PushSubscription) => ({
  scope: new URL('/tenon-browser-push/', location.origin).href, active: {}, update: vi.fn().mockResolvedValue(undefined),
  pushManager: { subscribe: vi.fn().mockResolvedValue(subscription), getSubscription: vi.fn().mockResolvedValue(subscription) },
}) as unknown as ServiceWorkerRegistration

beforeEach(() => {
  vi.clearAllMocks()
  auth.session = 'account-a'; auth.revision = 1
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('PushManager', function () {})
  vi.stubGlobal('Notification', { permission: 'default' })
  vi.stubGlobal('crypto', webcrypto)
  api.getBrowserPushConfigApi.mockResolvedValue({ data: { publicKey: key, subscriptionHashes: [] } })
  api.subscribeBrowserPushApi.mockResolvedValue({ data: { endpointHash: 'digest' } })
  api.unsubscribeBrowserPushApi.mockResolvedValue({ data: {} })
})
afterEach(() => {
  vi.unstubAllGlobals()
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: undefined })
})
function installServiceWorker(reg: ServiceWorkerRegistration, existing = true) {
  const manager = { getRegistration: vi.fn().mockResolvedValue(existing ? reg : undefined),
                    register: vi.fn().mockResolvedValue(reg) }
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: manager })
  return manager
}

describe('browser notification opt-in', () => {
  it('requires a secure supported browser', () => {
    installServiceWorker(registration(makeSubscription()))
    expect(supportsBrowserPush()).toBe(true)
    vi.stubGlobal('isSecureContext', false)
    expect(supportsBrowserPush()).toBe(false)
  })
  it('prepares a scoped worker without asking for notifications or subscribing', async () => {
    const reg = registration(makeSubscription())
    const manager = installServiceWorker(reg, false)
    await prepareBrowserPushRegistration()
    expect(manager.register).toHaveBeenCalledWith('/tenon-browser-push/sw.js', { scope: '/tenon-browser-push/' })
    expect(reg.pushManager.subscribe).not.toHaveBeenCalled()
    expect(api.subscribeBrowserPushApi).not.toHaveBeenCalled()
  })
  it('subscribes only on enable and sends keys to own server', async () => {
    const subscription = makeSubscription()
    const reg = registration(subscription)
    installServiceWorker(reg)
    const cfg = await getBrowserPushConfig()
    expect(await enableBrowserPush(reg, cfg, null)).toBe('digest')
    expect(reg.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) })
    expect(api.subscribeBrowserPushApi).toHaveBeenCalledWith({ endpoint, p256dh: 'public', auth: 'secret', applicationKey: key, showPreview: true })
  })
  it('updates only the current browser preview without recreating the subscription', async () => {
    const sub = makeSubscription()
    const hash = await browserEndpointHash(endpoint)
    await setBrowserPushPreview(sub, false)
    expect(api.updateBrowserPushPreviewApi).toHaveBeenCalledWith({ endpointHash: hash, showPreview: false })
    expect(api.subscribeBrowserPushApi).not.toHaveBeenCalled()
    expect(sub.unsubscribe).not.toHaveBeenCalled()
  })
  it('releases an newly created subscription if the authenticated account changes', async () => {
    const subscription = makeSubscription()
    const reg = registration(subscription)
    vi.mocked(reg.pushManager.subscribe).mockImplementation(async () => {
      auth.session = 'account-b'; auth.revision += 1
      return subscription
    })
    installServiceWorker(reg)
    await expect(enableBrowserPush(reg, { publicKey: key, subscriptionHashes: [] }, null)).rejects.toThrow('Session changed')
    expect(api.subscribeBrowserPushApi).not.toHaveBeenCalled()
    expect(subscription.unsubscribe).toHaveBeenCalled()
  })
  it('cancels only current hashed subscription and local browser, or all user subscriptions', async () => {
    const subscription = makeSubscription()
    const hash = await browserEndpointHash(endpoint)
    await disableBrowserPush(subscription)
    expect(api.unsubscribeBrowserPushApi).toHaveBeenCalledWith({ endpointHash: hash })
    expect(subscription.unsubscribe).toHaveBeenCalled()
    await disableBrowserPush(null, true)
    expect(api.unsubscribeBrowserPushApi).toHaveBeenCalledWith({ all: true })
  })
  it('unsubscribes locally on logout even if endpoint revocation is offline', async () => {
    const subscription = makeSubscription()
    installServiceWorker(registration(subscription))
    api.unsubscribeBrowserPushApi.mockRejectedValueOnce(new Error('offline'))
    await expect(releaseBrowserPushForLogout()).rejects.toThrow('offline')
    expect(subscription.unsubscribe).toHaveBeenCalled()
  })
})

describe('notification service worker', () => {
  it('preserves legacy generic alerts and shows authenticated preview payloads without using their URLs', async () => {
    const handlers = new Map<string, (event: any) => void>()
    const showNotification = vi.fn().mockResolvedValue(undefined)
    const openWindow = vi.fn().mockResolvedValue(undefined)
    const scope = {
      navigator: { language: 'zh-CN' },
      registration: { showNotification },
      clients: { matchAll: vi.fn().mockResolvedValue([]), openWindow },
      location: { origin: 'https://tenon.example' },
      addEventListener: (name: string, handler: any) => handlers.set(name, handler),
    }
    runInNewContext(readFileSync('public/tenon-browser-push/sw.js', 'utf8'), { self: scope, URL })
    let pending: Promise<unknown> | undefined
    handlers.get('push')?.({
      data: { json: () => ({ version: 1, messageId: '123', title: 'PRIVATE', url: 'https://evil.example' }) },
      waitUntil: (promise: Promise<unknown>) => { pending = promise },
    })
    await pending
    expect(showNotification).toHaveBeenCalledWith('Tenon', expect.objectContaining({
      tag: 'tenon-message-123', body: '您有一条新消息，点击查看消息中心。',
    }))
    handlers.get('push')?.({
      data: { json: () => ({ version: 2, messageId: '456', title: '训练完成', body: '结果已保存', url: 'https://evil.example' }) },
      waitUntil: (promise: Promise<unknown>) => { pending = promise },
    })
    await pending
    expect(showNotification).toHaveBeenCalledWith('训练完成', expect.objectContaining({
      tag: 'tenon-message-456', body: '结果已保存',
    }))
    handlers.get('notificationclick')?.({
      notification: { close: vi.fn(), data: { url: 'https://evil.example' } },
      waitUntil: (promise: Promise<unknown>) => { pending = promise },
    })
    await pending
    expect(openWindow).toHaveBeenCalledWith('https://tenon.example/message')
  })
})
