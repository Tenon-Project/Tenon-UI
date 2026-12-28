import { getBrowserPushConfigApi, subscribeBrowserPushApi, unsubscribeBrowserPushApi, updateBrowserPushPreviewApi, type BrowserPushConfig } from '@/shared/api/message'
import { unwrapApiResponse } from '@/shared/api/response'
import { tokenStorage, authenticationRevision } from '@/shared/auth/tokenStorage'

const SCOPE = '/tenon-browser-push/'
const SCRIPT = '/tenon-browser-push/sw.js'

export function supportsBrowserPush(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext && 'Notification' in window &&
    'serviceWorker' in navigator && 'PushManager' in window && Boolean(globalThis.crypto?.subtle)
}

function capturedSession() {
  const id = tokenStorage.getSessionId()
  const revision = authenticationRevision.value
  return () => id === tokenStorage.getSessionId() && revision === authenticationRevision.value && Boolean(tokenStorage.getAccess())
}

function decodePublicKey(key: string): Uint8Array<ArrayBuffer> {
  const binary = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - key.length % 4) % 4))
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}

export async function browserEndpointHash(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function getBrowserPushConfig(): Promise<BrowserPushConfig> {
  const config = unwrapApiResponse<BrowserPushConfig>(await getBrowserPushConfigApi())
  if (!config?.publicKey || !Array.isArray(config.subscriptionHashes)) throw new Error('Invalid push configuration')
  return config
}

export async function currentBrowserPushRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!supportsBrowserPush()) return undefined
  const registration = await navigator.serviceWorker.getRegistration(SCOPE)
  return registration?.scope === new URL(SCOPE, location.origin).href ? registration : undefined
}

export async function prepareBrowserPushRegistration(): Promise<ServiceWorkerRegistration> {
  if (!supportsBrowserPush()) throw new Error('Browser push unsupported')
  const existing = await currentBrowserPushRegistration()
  const registration = existing ?? await navigator.serviceWorker.register(SCRIPT, { scope: SCOPE })
  // An already subscribed browser must fetch the new worker before changing
  // preview permission; the legacy worker still understood generic alerts.
  if (existing) await registration.update()
  const worker = registration.installing ?? registration.waiting
  if (registration.active && !worker) return registration
  if (!worker) throw new Error('Push worker unavailable')
  await new Promise<void>((resolve, reject) => {
    function cleanup() {
      clearTimeout(timer)
      worker?.removeEventListener('statechange', inspect)
    }
    function inspect() {
      if (worker?.state === 'activated') { cleanup(); resolve() }
      else if (worker?.state === 'redundant') { cleanup(); reject(new Error('Push worker unavailable')) }
    }
    const timer = window.setTimeout(() => { cleanup(); reject(new Error('Push worker timeout')) }, 12000)
    worker.addEventListener('statechange', inspect)
    inspect()
  })
  return registration
}

function matchingKey(subscription: PushSubscription, expected: Uint8Array): boolean {
  const key = subscription.options.applicationServerKey
  if (!key) return false
  const bytes = new Uint8Array(key)
  return bytes.length === expected.length && bytes.every((byte, i) => byte === expected[i])
}

export async function enableBrowserPush(registration: ServiceWorkerRegistration, config: BrowserPushConfig,
                                        previous: PushSubscription | null, showPreview = true): Promise<string> {
  const sameSession = capturedSession()
  if (!sameSession()) throw new Error('Session changed')
  const publicKey = decodePublicKey(config.publicKey)
  let subscription = previous
  let created = false
  try {
    if (subscription) {
      const digest = await browserEndpointHash(subscription.endpoint)
      if (!config.subscriptionHashes.includes(digest) || !matchingKey(subscription, publicKey)) {
        await subscription.unsubscribe()
        subscription = null
      }
    }
    if (!sameSession()) throw new Error('Session changed')
    // 无现有订阅时在用户点击事件内直接调用；浏览器负责显示授权提示。
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
      created = true
    }
    if (!sameSession()) throw new Error('Session changed')
    const data = subscription.toJSON()
    if (!data.endpoint || !data.keys?.p256dh || !data.keys?.auth) throw new Error('Invalid subscription')
    const res = unwrapApiResponse<{ endpointHash: string }>(await subscribeBrowserPushApi({
      endpoint: data.endpoint, p256dh: data.keys.p256dh, auth: data.keys.auth, applicationKey: config.publicKey, showPreview,
    }))
    if (!sameSession() || !res.endpointHash) throw new Error('Session changed')
    return res.endpointHash
  } catch (error) {
    // 服务端注册失败或会话切换时，不留一个未受当前账户管理的新订阅。
    if (created && subscription) await subscription.unsubscribe().catch(() => false)
    throw error
  }
}

export async function setBrowserPushPreview(subscription: PushSubscription, showPreview: boolean): Promise<void> {
  const sameSession = capturedSession()
  if (!sameSession()) throw new Error('Session changed')
  const endpointHash = await browserEndpointHash(subscription.endpoint)
  if (!sameSession()) throw new Error('Session changed')
  await updateBrowserPushPreviewApi({ endpointHash, showPreview })
  if (!sameSession()) throw new Error('Session changed')
}

export async function disableBrowserPush(subscription: PushSubscription | null, all = false): Promise<void> {
  const sameSession = capturedSession()
  if (!sameSession()) throw new Error('Session changed')
  if (all) {
    await unsubscribeBrowserPushApi({ all: true })
  } else if (subscription) {
    const hash = await browserEndpointHash(subscription.endpoint)
    if (!sameSession()) throw new Error('Session changed')
    await unsubscribeBrowserPushApi({ endpointHash: hash })
  }
  if (sameSession() && subscription) {
    // 服务端先撤销记录，确保即使浏览器自身取消失败也不再投递。
    await subscription.unsubscribe().catch(() => false)
  }
}

export async function releaseBrowserPushForLogout(): Promise<void> {
  const sameSession = capturedSession()
  if (!sameSession() || !supportsBrowserPush()) return
  const registration = await currentBrowserPushRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription || !sameSession()) return
  try { await disableBrowserPush(subscription) }
  finally {
    // 登出时即使服务器请求失败也撤销当前本地授权端点；410/404 自动清理服务端。
    if (sameSession()) await subscription.unsubscribe().catch(() => false)
  }
}
