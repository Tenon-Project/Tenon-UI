/**
 * 前端插件 SDK 公开门面（``@/shared/plugin-sdk``）。
 *
 * - HTTP / 路由前缀 / 路径穿越保护由 ``./pluginHttpClient`` 实现。
 * - WebSocket 票据化由 ``@/shared/realtime/client`` 提供；本 SDK 只代理出受控
 *   能力，不让插件直接访问底层 ``WebSocket``。
 * - 插件能力始终遵循"零信任"原则：所有出口由宿主 HTTP、受限对象上传或 realtime
 *   能力管理，禁止插件绕过。
 *
 * 用法（宿主侧）：
 *
 *     const sdk = createPluginSDK({
 *       pluginId: 'example-agent',
 *       permissions: user.permissionCodes,
 *     })
 *
 * 用法（插件 SFC 侧）：通过 ``inject('pluginSDK')`` 取到同一对象，或直接
 * ``inject('httpClient')``/``inject('realtimeClient')`` 取到等价实现。
 */
import { computed, inject, onMounted, onUnmounted, provide, reactive, ref, watch, type InjectionKey, type Ref } from 'vue'
import httpClient from '../api/http'
import {
  closeWebSocket,
  createWebSocket,
  getWebSocketBaseUrl,
  withAccessToken,
  withDownloadTicket,
  withWsTicket,
  type RealtimeClient as RawRealtimeClient,
  type WebSocketConfig,
} from '../realtime/client'
import {
  PluginStreamClient,
  type PluginStreamClientStatus,
  type PluginStreamClientOptions,
  type StreamEvent,
  type StreamTicket,
} from '../realtime/PluginStreamClient'
import { apiPluginsPath } from '../api/paths'
import { formatBrowserDateTime } from '../time/datetime'
import { isReducedMotion } from '../motion/preference'
import { MOTION_DISTANCE, MOTION_DURATION, MOTION_EASING } from '../motion/tokens'
import { createPluginHttpClient, type HostHttpClient, type PluginHttpClient } from './pluginHttpClient'
import {
  createPluginLifecycleGuard,
  getPendingPluginUpdate,
  listPendingPluginUpdates,
  resolvePendingPluginUpdate,
  usePluginEditGuard,
  type DirtyRegistrationOptions,
  type PendingPluginUpdate,
  type PluginLifecycleGuard,
  type SubmitOutcome,
} from './editGuard'
import {
  onPluginRevoked,
  onPluginUpdated,
  pluginRenderRevision,
  reconcilePluginRuntimeState,
  registerPluginCleanup,
  startPluginRuntimeSync,
  stopPluginRuntimeSync,
} from './runtimeSync'

export {
  PluginStreamClient,
  usePluginEditGuard,
  getPendingPluginUpdate,
  listPendingPluginUpdates,
  resolvePendingPluginUpdate,
  startPluginRuntimeSync,
  stopPluginRuntimeSync,
  reconcilePluginRuntimeState,
  onPluginRevoked,
  onPluginUpdated,
  pluginRenderRevision,
}
export type {
  PluginStreamClientStatus,
  StreamEvent,
  StreamTicket,
  DirtyRegistrationOptions,
  PendingPluginUpdate,
  PluginLifecycleGuard,
  SubmitOutcome,
}
export { mountGuardCardBridge } from './guardCardSdk'
export type {
  GuardCardReadyMessage,
  GuardCardRenderMessage,
  GuardCardResizeMessage,
  MountGuardCardBridgeOptions,
} from './guardCardSdk'

export type NotifyType = 'success' | 'error' | 'warning' | 'info'

/** 插件 realtime 能力门面 — 不暴露原生 ``WebSocket``，仅给票据化包装。 */
export interface PluginRealtime {
  /** 给插件用的 WebSocket URL（``/api/plugins/{plugin_id}/ws/{path}``）。 */
  resolvePluginWebSocketUrl(path?: string): string
  /** 创建一条受控 WebSocket（自动附加票据，断线重连）。 */
  createWebSocket(url: string, config?: WebSocketConfig): Promise<RawRealtimeClient>
  /** 票据化 URL（HTTP/WS 同源访问受保护资源）。 */
  withDownloadTicket(url: string): Promise<string>
  withWsTicket(url: string): Promise<string>
}

/** 插件持久化能力门面 — 命名空间隔离的 ``localStorage`` 包装。 */
export interface PluginStorage {
  get<T = unknown>(key: string, fallback?: T): T | undefined
  set(key: string, value: unknown): void
  remove(key: string): void
  /** 清空当前插件命名空间下的所有键（不会影响其他插件或宿主键）。 */
  clear(): void
}

/** 插件日志门面 — 自动加 ``[plugin:{id}]`` 前缀。 */
export interface PluginLogger {
  debug(...args: unknown[]): void
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

export interface PluginSDK {
  readonly pluginId: string | null
  readonly permissions: readonly string[]
  api: {
    request: <T = unknown>(url: string, options?: Record<string, unknown>, requestOptions?: { raw?: boolean }) => Promise<T>
    get: <T = unknown>(url: string) => Promise<T>
    post: <T = unknown>(url: string, body?: unknown) => Promise<T>
    raw: HostHttpClient
    /** 完整 PluginHttpClient（含 put/patch/delete/head/options）。 */
    client: PluginHttpClient
  }
  notify: (msg: string, type?: NotifyType) => void
  hasPermission: (code: string) => boolean
  i18n: (key: string, params?: Record<string, unknown>) => string
  realtime: PluginRealtime
  storage: PluginStorage
  log: PluginLogger
  lifecycle?: PluginLifecycleGuard
}

export class PluginClientError extends Error {
  code: string
  retryable: boolean
  retryAfter?: number | null
  traceId: string
  fieldErrors: Record<string, string[]>
  details: Record<string, unknown>
  docsUrl: string

  constructor(payload: Record<string, any> = {}) {
    super(String(payload.message || '插件请求失败'))
    this.name = 'PluginClientError'
    this.code = String(payload.code || 'PLUGIN_ERROR')
    this.retryable = Boolean(payload.retryable)
    this.retryAfter = payload.retry_after ?? payload.retryAfter ?? null
    this.traceId = String(payload.trace_id || payload.traceId || '')
    this.fieldErrors = payload.field_errors || payload.fieldErrors || {}
    this.details = payload.details || {}
    this.docsUrl = String(payload.docs_url || payload.docsUrl || '')
  }
}

export const pluginSDKKey: InjectionKey<PluginSDK> = Symbol('tenon.pluginSDK')

const ALLOWED_DEPENDENCIES = new Set([
  'vue', 'vue-router', 'pinia', 'vuetify', 'dayjs', 'lodash-es',
])

const SENSITIVE_STORAGE_RE = /(authorization|bearer|token|secret|password|passwd|private[_-]?key|ws[_-]?ticket|download[_-]?ticket|presigned|signature)/i

export function validateDependency(name: string): boolean {
  return ALLOWED_DEPENDENCIES.has(name)
}

export function providePluginSDK(sdk: PluginSDK): PluginSDK {
  provide(pluginSDKKey, sdk)
  provide('pluginSDK', sdk)
  provide('httpClient', sdk.api.client)
  return sdk
}

function assertSafePluginStoredValue(key: string, value: unknown) {
  const keyText = String(key || '')
  const valueText = typeof value === 'string' ? value : JSON.stringify(value ?? null)
  if (SENSITIVE_STORAGE_RE.test(keyText) || SENSITIVE_STORAGE_RE.test(valueText || '')) {
    throw new PluginClientError({
      code: 'PLUGIN_STORAGE_SENSITIVE_VALUE',
      message: '插件本地状态不能保存 token、Secret、密码、ticket、预签名 URL 或私钥',
      field_errors: { [keyText || 'value']: ['sensitive_value'] },
    })
  }
}

/** 获得给插件用的 WebSocket URL，路径前缀固定为 ``/api/plugins/{plugin_id}/ws``。 */
function buildPluginWebSocketUrl(pluginId: string, subPath = ''): string {
  const cleaned = String(subPath || '').replace(/^\/+/, '')
  const apiPath = apiPluginsPath(`/${pluginId}/ws${cleaned ? `/${cleaned}` : ''}`)
  return `${getWebSocketBaseUrl()}${apiPath}`
}

function buildStorage(pluginId: string | null): PluginStorage {
  const namespace = `plugin:${pluginId ?? 'unknown'}:`
  const safeStorage = (): Storage | null => {
    try {
      return typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null
    } catch {
      return null
    }
  }
  return {
    get<T = unknown>(key: string, fallback?: T): T | undefined {
      const ls = safeStorage()
      if (!ls) return fallback
      const raw = ls.getItem(namespace + key)
      if (raw === null) return fallback
      try {
        return JSON.parse(raw) as T
      } catch {
        return raw as unknown as T
      }
    },
    set(key, value) {
      assertSafePluginStoredValue(key, value)
      const ls = safeStorage()
      if (!ls) return
      try {
        ls.setItem(namespace + key, JSON.stringify(value))
      } catch {
        // QuotaExceeded 等忽略，宿主不应让插件 storage 异常影响主流程
      }
    },
    remove(key) {
      const ls = safeStorage()
      if (!ls) return
      ls.removeItem(namespace + key)
    },
    clear() {
      const ls = safeStorage()
      if (!ls) return
      const toRemove: string[] = []
      for (let i = 0; i < ls.length; i += 1) {
        const k = ls.key(i)
        if (k && k.startsWith(namespace)) toRemove.push(k)
      }
      for (const k of toRemove) ls.removeItem(k)
    },
  }
}

function buildLogger(pluginId: string | null): PluginLogger {
  const tag = `[plugin:${pluginId ?? 'unknown'}]`
  // 不把宿主 console 直接暴露给插件代码，封一层让 plugin id 始终可见。
  return {
    debug: (...args) => console.debug(tag, ...args),
    info: (...args) => console.info(tag, ...args),
    warn: (...args) => console.warn(tag, ...args),
    error: (...args) => console.error(tag, ...args),
  }
}

function buildRealtime(pluginId: string | null): PluginRealtime {
  return {
    resolvePluginWebSocketUrl(path = '') {
      return pluginId ? buildPluginWebSocketUrl(pluginId, path) : ''
    },
    async createWebSocket(url, config) {
      const ws = await createWebSocket(url, config)
      if (pluginId) {
        registerPluginCleanup(pluginId, () => {
          try {
            if (typeof (ws as any)?.close === 'function') (ws as any).close()
          } catch {
            // 忽略关闭异常
          }
        })
      }
      return ws
    },
    withDownloadTicket,
    withWsTicket,
  }
}

export function createPluginSDK(context: {
  pluginId?: string | null
  permissions: string[]
  client?: HostHttpClient
  notify?: (msg: string, type?: NotifyType) => void
  i18n?: (key: string, params?: Record<string, unknown>) => string
  hasPermission?: (code: string | string[]) => boolean
}): PluginSDK {
  const pluginId = context.pluginId?.trim() || null
  const http = createPluginHttpClient({
    pluginId,
    client: context.client ?? httpClient,
  })
  const permissions = Object.freeze([...context.permissions])

  return {
    pluginId,
    permissions,
    api: {
      request: async <T = unknown>(url: string, options: Record<string, unknown> = {}, requestOptions: { raw?: boolean } = {}) => {
        const response = await http.request(url, options, requestOptions)
        return response.data as T
      },
      get: async <T = unknown>(url: string) => {
        const response = await http.get(url)
        return (response as { data?: T } | null | undefined)?.data as T
      },
      post: async <T = unknown>(url: string, body?: unknown) => {
        const response = await http.post(url, body)
        return (response as { data?: T } | null | undefined)?.data as T
      },
      raw: http.raw,
      client: http,
    },
    notify: (msg, type = 'info') => {
      if (context.notify) {
        context.notify(msg, type)
      } else {
        console.log(`[plugin:${type}]`, msg)
      }
    },
    hasPermission: (code) => {
      if (context.hasPermission) return Boolean(context.hasPermission(code))
      return permissions.includes(code) || permissions.includes('all')
    },
    i18n: (key, params) => {
      return context.i18n?.(key, params) ?? key
    },
    realtime: buildRealtime(pluginId),
    storage: buildStorage(pluginId),
    log: buildLogger(pluginId),
    lifecycle: createPluginLifecycleGuard(pluginId),
  }
}

export { closeWebSocket }
export type { HostHttpClient, PluginHttpClient } from './pluginHttpClient'
export type { RawRealtimeClient as RealtimeClient, WebSocketConfig }

export function usePluginSDK(): PluginSDK {
  const sdk = inject(pluginSDKKey) || inject<PluginSDK>('pluginSDK')
  if (!sdk) {
    throw new PluginClientError({ code: 'PLUGIN_SDK_NOT_PROVIDED', message: 'pluginSDK 未注入' })
  }
  return sdk
}

export function usePluginHttp() {
  return usePluginSDK().api
}

export function usePluginRealtime() {
  return usePluginSDK().realtime
}

export function usePluginStorage() {
  return usePluginSDK().storage
}

export function usePluginHost() {
  const sdk = usePluginSDK()
  return {
    pluginId: sdk.pluginId,
    notify: sdk.notify,
    hasPermission: sdk.hasPermission,
    i18n: sdk.i18n,
  }
}

export function usePluginCapabilities() {
  const sdk = usePluginSDK()
  const catalog = ref<Record<string, string>>({})
  const load = async () => {
    const data = await sdk.api.get<any>(apiPluginsPath('/devtools/catalog'))
    catalog.value = data?.capabilities || data?.data?.capabilities || {}
    return catalog.value
  }
  const available = (name: string) => Boolean(catalog.value[name])
  const requireCapability = (name: string) => {
    if (!available(name)) {
      throw new PluginClientError({ code: 'PLUGIN_CAPABILITY_UNAVAILABLE', message: `能力不可用: ${name}` })
    }
  }
  return { catalog, load, available, require: requireCapability }
}

export function usePluginPermission(permission?: string | string[]) {
  const sdk = usePluginSDK()
  const allowed = computed(() => {
    if (!permission) return true
    if (Array.isArray(permission)) return permission.some((item) => sdk.hasPermission(item))
    return sdk.hasPermission(permission)
  })
  return { allowed, hasPermission: sdk.hasPermission }
}

export function usePluginFeature(name: string, permission?: string | string[]) {
  const permissions = usePluginPermission(permission)
  return { enabled: permissions.allowed, name }
}

export function usePluginRouter() {
  const sdk = usePluginSDK()
  const current = reactive({ params: {}, query: new URLSearchParams(globalThis.location?.search || '') })
  const push = (path: string, query: Record<string, string | number | boolean> = {}) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) params.set(key, String(value))
    globalThis.history?.pushState({}, '', `${path}${params.size ? `?${params}` : ''}`)
  }
  const backToHost = () => globalThis.history?.back()
  const openHostResource = (path: string) => push(path)
  const beforeLeave = (guard: () => boolean | string) => {
    const handler = (event: BeforeUnloadEvent) => {
      const result = guard()
      if (result === true) return
      event.preventDefault()
      event.returnValue = typeof result === 'string' ? result : ''
    }
    globalThis.addEventListener?.('beforeunload', handler)
    return () => globalThis.removeEventListener?.('beforeunload', handler)
  }
  return { pluginId: sdk.pluginId, current, push, backToHost, openHostResource, beforeLeave }
}

export function usePluginNotification() {
  const sdk = usePluginSDK()
  return {
    toast: sdk.notify,
    success: (message: string) => sdk.notify(message, 'success'),
    error: (message: string) => sdk.notify(message, 'error'),
    warning: (message: string) => sdk.notify(message, 'warning'),
    info: (message: string) => sdk.notify(message, 'info'),
  }
}

export function usePluginTask() {
  const sdk = usePluginSDK()
  const tasks = ref<Record<string, any>>({})
  return {
    tasks,
    submit: async (url: string, payload: unknown) => sdk.api.post(url, payload),
    refresh: async (url: string) => sdk.api.get(url),
    cancel: async (url: string, payload: unknown = {}) => sdk.api.post(url, payload),
  }
}

export function usePluginUpload() {
  const sdk = usePluginSDK()
  const progress = ref(0)
  const upload = async (url: string, body: FormData | Record<string, unknown>) => sdk.api.post(url, body)
  return { progress, upload, pause: () => undefined, cancel: () => undefined, retry: upload }
}

export function usePluginDownload() {
  const sdk = usePluginSDK()
  const progress = ref(0)
  const download = async (url: string) => sdk.realtime.withDownloadTicket(url)
  return { progress, download }
}

export function usePluginWebSocket(path = '') {
  const sdk = usePluginSDK()
  const status = ref<'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed' | 'failed'>('idle')
  const client = ref<RawRealtimeClient | null>(null)
  const connect = async () => {
    status.value = 'connecting'
    try {
      const wsUrl = sdk.realtime.resolvePluginWebSocketUrl(path)
      client.value = await sdk.realtime.createWebSocket(wsUrl)
      status.value = 'open'
    } catch (error) {
      status.value = 'failed'
      throw error
    }
  }
  const close = () => {
    if (client.value) client.value.close()
    status.value = 'closed'
  }
  onUnmounted(close)
  return { status, client, connect, close }
}

interface PluginStreamComposableOptions extends Omit<PluginStreamClientOptions, 'fetchTicket' | 'transport' | 'onStatus'> {
  streamId: string
  fetchTicket: () => Promise<StreamTicket>
  transport?: 'ws' | 'sse'
}

function usePluginStreamClient(options: PluginStreamComposableOptions) {
  const sdk = usePluginSDK()
  if (!sdk.pluginId) {
    throw new PluginClientError({ code: 'PLUGIN_ID_MISSING', message: '缺少 pluginId，无法订阅插件实时流' })
  }
  const status = ref<PluginStreamClientStatus>('idle')
  const events = ref<StreamEvent[]>([]) as Ref<StreamEvent[]>
  const error = ref<Error | null>(null)
  const client = new PluginStreamClient(sdk.pluginId, options.streamId, {
    ...options,
    onStatus: (nextStatus) => { status.value = nextStatus },
  })
  client.onEvent((event) => {
    events.value.push(event)
  })
  client.onError((nextError) => {
    error.value = nextError
  })
  const connect = () => client.connect()
  const close = () => client.close()
  onUnmounted(close)
  return { status, events, error, client, connect, close }
}

export function usePluginStream(options: PluginStreamComposableOptions | string = '') {
  if (typeof options === 'string') {
    return usePluginWebSocket(options)
  }
  return usePluginStreamClient(options)
}

export function usePluginSSE(options: PluginStreamComposableOptions | string = '') {
  if (typeof options === 'string') {
    return usePluginWebSocket(options)
  }
  return usePluginStreamClient({ ...options, transport: 'sse' })
}

export function usePluginPolling<T>(loader: () => Promise<T>, intervalMs = 30000) {
  const data = ref<T>()
  const loading = ref(false)
  let timer: ReturnType<typeof globalThis.setInterval> | undefined
  const refresh = async () => {
    loading.value = true
    try {
      data.value = await loader()
    } finally {
      loading.value = false
    }
  }
  onMounted(() => {
    refresh()
    timer = globalThis.setInterval(refresh, intervalMs)
  })
  onUnmounted(() => {
    if (timer) globalThis.clearInterval(timer)
  })
  return { data, loading, refresh }
}

export function usePluginPagedQuery<T>(loader: (params: { page: number; pageSize: number }) => Promise<T>, pageSize = 20) {
  const page = ref(1)
  const data = ref<T>()
  const loading = ref(false)
  const refresh = async () => {
    loading.value = true
    try {
      data.value = await loader({ page: page.value, pageSize })
    } finally {
      loading.value = false
    }
  }
  watch(page, refresh, { immediate: true })
  return { page, pageSize, data, loading, refresh }
}

export function usePluginInfiniteQuery<T>(loader: (params: { page: number }) => Promise<T[]>) {
  const page = ref(0)
  const items = ref<T[]>([]) as Ref<T[]>
  const loading = ref(false)
  const loadMore = async () => {
    loading.value = true
    try {
      page.value += 1
      items.value.push(...await loader({ page: page.value }))
    } finally {
      loading.value = false
    }
  }
  return { page, items, loading, loadMore }
}

export function usePluginLazyComponent(loader: () => Promise<any>) {
  const component = ref<any>(null)
  const load = async () => {
    component.value = await loader()
    return component.value
  }
  return { component, load }
}

export function usePluginLazyVisible(loader: () => Promise<any>) {
  return usePluginLazyComponent(loader)
}

export function usePluginState<T extends object>(storeIdOrInitial: string | T, factory?: () => T) {
  const initial = typeof storeIdOrInitial === 'string'
    ? (factory ? factory() : {} as T)
    : storeIdOrInitial
  return reactive({ ...initial }) as T
}

export function usePluginLocalState<T>(key: string, initial: T) {
  const sdk = usePluginSDK()
  const state = ref<T>(sdk.storage.get<T>(key, initial) ?? initial)
  watch(state, (value) => sdk.storage.set(key, value), { deep: true })
  return state
}

export function usePluginSessionState<T>(key: string, initial: T) {
  const sdk = usePluginSDK()
  const storageKey = `plugin:${sdk.pluginId ?? 'unknown'}:${key}`
  const raw = globalThis.sessionStorage?.getItem(storageKey)
  let parsed = initial
  try {
    parsed = raw ? JSON.parse(raw) : initial
  } catch {
    parsed = initial
    globalThis.sessionStorage?.removeItem(storageKey)
  }
  const state = ref<T>(parsed)
  watch(state, (value) => {
    assertSafePluginStoredValue(key, value)
    globalThis.sessionStorage?.setItem(storageKey, JSON.stringify(value))
  }, { deep: true })
  return state
}

export function usePluginPersistentState<T>(
  key: string,
  initial: T,
  options: { backend?: 'local' | 'session' | 'server'; namespace?: string } = {},
) {
  if (options.backend === 'session') return usePluginSessionState(key, initial)
  if (options.backend === 'server') return usePluginUserPreference(key, initial, options.namespace)
  return usePluginLocalState(key, initial)
}

export function usePluginUserPreference<T>(key: string, initial: T, namespace = 'default') {
  const sdk = usePluginSDK()
  const value = ref<T>(initial)
  const version = ref<number | null>(null)
  const load = async () => {
    const result = await sdk.api.get<any>(apiPluginsPath(`/${sdk.pluginId}/user-preferences?namespace=${encodeURIComponent(namespace)}&key=${encodeURIComponent(key)}`))
    const pref = (result?.preferences || result?.data?.preferences || [])[0]
    if (pref) {
      value.value = pref.value
      version.value = Number(pref.version || 0) || null
    }
    return value.value
  }
  const save = async () => {
    assertSafePluginStoredValue(key, value.value)
    return sdk.api.request(apiPluginsPath(`/${sdk.pluginId}/user-preferences`), {
      method: 'PUT',
      data: { preferences: [{ namespace, key, value: value.value, version: version.value }] },
    })
  }
  return { value, version, load, save, reset: () => { value.value = initial } }
}

export function usePluginPreferences(namespace = 'default') {
  const sdk = usePluginSDK()
  const preferences = ref<Record<string, any>>({})
  const load = async () => {
    const result = await sdk.api.get<any>(apiPluginsPath(`/${sdk.pluginId}/user-preferences?namespace=${encodeURIComponent(namespace)}`))
    const rows = result?.preferences || result?.data?.preferences || []
    preferences.value = Object.fromEntries(rows.map((item: any) => [item.key, item.value]))
    return preferences.value
  }
  const save = async (values: Record<string, any>) => {
    for (const [key, value] of Object.entries(values)) assertSafePluginStoredValue(key, value)
    return sdk.api.request(apiPluginsPath(`/${sdk.pluginId}/user-preferences`), {
      method: 'PUT',
      data: { preferences: Object.entries(values).map(([key, value]) => ({ namespace, key, value })) },
    })
  }
  return { preferences, load, save }
}

export function usePluginSettings() {
  const sdk = usePluginSDK()
  const values = ref<Record<string, any>>({})
  const schema = ref<Record<string, any>>({})
  const loading = ref(false)
  const load = async () => {
    loading.value = true
    try {
      const result = await sdk.api.get<any>('/config')
      values.value = result?.values || result?.data?.values || result || {}
      schema.value = result?.schema || result?.data?.schema || {}
      return values.value
    } finally {
      loading.value = false
    }
  }
  const save = async (nextValues: Record<string, any> = values.value) => {
    return sdk.api.client.put('/config', { values: nextValues })
  }
  return { values, schema, loading, load, save }
}

export function usePluginForm<T extends Record<string, any>>(initial: T) {
  const model = reactive({ ...initial }) as T
  const fieldErrors = ref<Record<string, string[]>>({})
  const setServerError = (error: any) => {
    fieldErrors.value = error?.field_errors || error?.fieldErrors || error?.data?.error?.field_errors || {}
  }
  return { model, fieldErrors, setServerError }
}

export function usePluginI18n() {
  const sdk = usePluginSDK()
  return { t: sdk.i18n }
}

export function usePluginTime() {
  return {
    format: (value: string | number | Date, options?: Intl.DateTimeFormatOptions) => formatBrowserDateTime(value, options) ?? '',
    relative: (value: string | number | Date) => new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(Math.round((new Date(value).getTime() - Date.now()) / 60000), 'minute'),
  }
}

export const PLUGIN_MOTION_CSS_TOKENS = Object.freeze({
  easeStandard: 'var(--tenon-motion-ease-standard)',
  easeEnter: 'var(--tenon-motion-ease-enter)',
  easeExit: 'var(--tenon-motion-ease-exit)',
  durationMicro: 'var(--tenon-motion-duration-micro)',
  durationShort: 'var(--tenon-motion-duration-short)',
  durationEnter: 'var(--tenon-motion-duration-enter)',
  durationExit: 'var(--tenon-motion-duration-exit)',
  distanceSm: 'var(--tenon-motion-distance-sm)',
})

export function prefersReducedMotion(): boolean {
  return isReducedMotion()
}

export function usePluginMotion() {
  return {
    prefersReducedMotion,
    cssTokens: PLUGIN_MOTION_CSS_TOKENS,
    easing: MOTION_EASING,
    duration: MOTION_DURATION,
    distance: MOTION_DISTANCE,
  }
}

export function usePluginTheme() {
  const dark = ref(globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false)
  return {
    dark,
    tokens: reactive({ density: 'default', radius: 8 }),
    motion: PLUGIN_MOTION_CSS_TOKENS,
  }
}

export function usePluginDebug() {
  const sdk = usePluginSDK()
  return {
    trace: (message: string, data: Record<string, unknown> = {}) => sdk.log.debug(message, data),
    error: (error: unknown) => sdk.log.error(error),
  }
}
