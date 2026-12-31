/**
 * 跨标签页插件版本更新与权限撤销同步器。
 *
 * 覆盖能力：
 * - 通过原生 SSE (/api/plugins/runtime-events/stream) 接收实时更新与撤权事件；
 * - 断线重连、页面重新可见 (visibilitychange)、路由导航时调用 /api/plugins/runtime-state 复核，防止漏掉更新；
 * - BroadcastChannel 同源多标签页同步；
 * - 普通升级：自动切换无编辑态页面，保留未保存输入并提示用户，不兼容接口阻止旧页面提交；
 * - 权限撤销 / 插件禁用：立即关闭相关实时订阅、中止活跃请求、清除缓存与敏感数据并通知退出受限页面。
 */
import { reactive } from 'vue'
import axiosplus from '@/shared/api/http'
import { apiPluginsPath } from '@/shared/api/paths'
import {
  clearPluginEditGuards,
  registerPendingPluginUpdate,
} from './editGuard'
import { clearPrebuiltPluginCache } from './prebuiltLoader'

export interface PluginRuntimeVersionInfo {
  version: string
  build_hash: string
  api_compat_version: string
  frontend_ready: boolean
}

export interface PluginRuntimeStateSnapshot {
  runtime_revision: number
  authz_revision: string
  plugins: Record<string, PluginRuntimeVersionInfo>
  ts: number
}

export interface PluginRevokedEvent {
  reason: string
  pluginId?: string
  userId?: number | null
}

/** 每个插件的响应式渲染代次：组件/页面监听该计数实现自动热切新版。 */
export const pluginRenderRevision = reactive<Record<string, number>>({})

const knownPlugins = new Map<string, PluginRuntimeVersionInfo>()
let knownAuthzRevision = ''
let knownRuntimeRevision = 0

const pluginCleanupCallbacks = new Map<string, Set<() => void>>()
const revokedListeners = new Set<(event: PluginRevokedEvent) => void>()
const updatedListeners = new Set<(pluginId: string, info: PluginRuntimeVersionInfo) => void>()

let eventSource: EventSource | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let reconnectDelayMs = 1000
let syncStarted = false
let broadcastChannel: BroadcastChannel | null = null
let lastReconcileAt = 0
let unloadCallback: ((pluginId: string) => void) | null = null

export function setPluginUnloadBridge(fn: (pluginId: string) => void): void {
  unloadCallback = fn
}

/** 注册插件级清理回调（如关闭 WS/SSE 订阅、中止在途 HTTP 请求），撤权/禁用时立即触发。 */
export function registerPluginCleanup(pluginId: string, cleanup: () => void): () => void {
  const id = String(pluginId || '').trim()
  if (!id) return () => {}
  let set = pluginCleanupCallbacks.get(id)
  if (!set) {
    set = new Set()
    pluginCleanupCallbacks.set(id, set)
  }
  set.add(cleanup)
  return () => {
    set?.delete(cleanup)
    if (set && set.size === 0) pluginCleanupCallbacks.delete(id)
  }
}

export function onPluginRevoked(listener: (event: PluginRevokedEvent) => void): () => void {
  revokedListeners.add(listener)
  return () => revokedListeners.delete(listener)
}

export function onPluginUpdated(
  listener: (pluginId: string, info: PluginRuntimeVersionInfo) => void,
): () => void {
  updatedListeners.add(listener)
  return () => updatedListeners.delete(listener)
}

function runPluginCleanups(pluginId?: string): void {
  if (pluginId) {
    const callbacks = pluginCleanupCallbacks.get(pluginId)
    if (callbacks) {
      for (const fn of [...callbacks]) {
        try {
          fn()
        } catch {
          // 忽略单个清理回调异常
        }
      }
      callbacks.clear()
      pluginCleanupCallbacks.delete(pluginId)
    }
    return
  }
  for (const id of [...pluginCleanupCallbacks.keys()]) {
    runPluginCleanups(id)
  }
}

function purgePluginSensitiveStorage(pluginId?: string): void {
  if (typeof sessionStorage === 'undefined') return
  const prefix = pluginId ? `plugin:${pluginId}:` : 'plugin:'
  try {
    const keysToRemove: string[] = []
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i)
      if (k && k.startsWith(prefix)) keysToRemove.push(k)
    }
    for (const k of keysToRemove) {
      sessionStorage.removeItem(k)
    }
  } catch {
    // 忽略受限存储环境错误
  }
}

export function handlePluginUpdatedEvent(
  pluginId: string,
  nextInfo: PluginRuntimeVersionInfo,
  reason = 'updated',
  fromBroadcast = false,
): void {
  const prev = knownPlugins.get(pluginId)
  const hashChanged = Boolean(prev && nextInfo.build_hash && prev.build_hash !== nextInfo.build_hash)
  const versionChanged = Boolean(prev && nextInfo.version && prev.version !== nextInfo.version)
  const incompatible = Boolean(
    prev &&
      nextInfo.api_compat_version &&
      prev.api_compat_version &&
      prev.api_compat_version !== nextInfo.api_compat_version,
  )

  knownPlugins.set(pluginId, nextInfo)
  if (!fromBroadcast && broadcastChannel) {
    try {
      broadcastChannel.postMessage({ type: 'plugin_updated', pluginId, nextInfo, reason })
    } catch {
      // 忽略广播失败
    }
  }

  if (!prev || (!hashChanged && !versionChanged)) {
    return
  }

  const applySwitch = () => {
    clearPrebuiltPluginCache(pluginId)
    unloadCallback?.(pluginId)
    pluginRenderRevision[pluginId] = (pluginRenderRevision[pluginId] || 0) + 1
    for (const listener of updatedListeners) {
      try {
        listener(pluginId, nextInfo)
      } catch {
        // 忽略监听器异常
      }
    }
  }

  const decision = registerPendingPluginUpdate(
    {
      pluginId,
      version: nextInfo.version,
      buildHash: nextInfo.build_hash,
      apiCompatVersion: nextInfo.api_compat_version,
      incompatible,
      reason,
      detectedAt: Date.now(),
    },
    applySwitch,
  )
  if (decision === 'apply_now') {
    applySwitch()
  }
}

export function handlePluginRevokedEvent(
  event: PluginRevokedEvent,
  fromBroadcast = false,
): void {
  const targetPlugin = event.pluginId ? String(event.pluginId).trim() : ''
  if (targetPlugin) {
    knownPlugins.delete(targetPlugin)
    runPluginCleanups(targetPlugin)
    clearPluginEditGuards(targetPlugin)
    clearPrebuiltPluginCache(targetPlugin)
    purgePluginSensitiveStorage(targetPlugin)
    unloadCallback?.(targetPlugin)
    pluginRenderRevision[targetPlugin] = (pluginRenderRevision[targetPlugin] || 0) + 1
  } else {
    // 权限撤销（可能影响多个插件）：立即清理所有插件活跃订阅与缓存
    runPluginCleanups()
    clearPrebuiltPluginCache()
    purgePluginSensitiveStorage()
    for (const pid of [...knownPlugins.keys()]) {
      clearPluginEditGuards(pid)
      unloadCallback?.(pid)
      pluginRenderRevision[pid] = (pluginRenderRevision[pid] || 0) + 1
    }
  }

  if (!fromBroadcast && broadcastChannel) {
    try {
      broadcastChannel.postMessage({ type: 'plugin_revoked', event })
    } catch {
      // 忽略广播失败
    }
  }

  for (const listener of revokedListeners) {
    try {
      listener(event)
    } catch {
      // 忽略监听器异常
    }
  }
}

/** 主动向后端复核当前已启用插件的构建指纹与用户权限版本（重连/切回可见/导航时调用）。 */
export async function reconcilePluginRuntimeState(force = false): Promise<PluginRuntimeStateSnapshot | null> {
  const now = Date.now()
  if (!force && now - lastReconcileAt < 1500) {
    return null
  }
  lastReconcileAt = now

  try {
    const res: any = await axiosplus.get(apiPluginsPath('/runtime-state'))
    const snapshot = (res?.data ?? res) as PluginRuntimeStateSnapshot
    if (!snapshot || typeof snapshot !== 'object' || !snapshot.plugins) return null

    if (knownAuthzRevision && snapshot.authz_revision && snapshot.authz_revision !== knownAuthzRevision) {
      knownAuthzRevision = snapshot.authz_revision
      handlePluginRevokedEvent({ reason: 'permission_revoked' })
    } else if (snapshot.authz_revision) {
      knownAuthzRevision = snapshot.authz_revision
    }

    const nextIds = new Set(Object.keys(snapshot.plugins))
    // 之前已知但现在不在已启用列表中的插件 -> 已被禁用或卸载
    for (const prevId of [...knownPlugins.keys()]) {
      if (!nextIds.has(prevId)) {
        handlePluginRevokedEvent({ reason: 'plugin_disabled', pluginId: prevId })
      }
    }

    for (const [pluginId, info] of Object.entries(snapshot.plugins)) {
      const prev = knownPlugins.get(pluginId)
      if (!prev) {
        knownPlugins.set(pluginId, info)
      } else if (
        (info.build_hash && prev.build_hash !== info.build_hash) ||
        (info.version && prev.version !== info.version)
      ) {
        handlePluginUpdatedEvent(pluginId, info, 'reconciled')
      }
    }

    knownRuntimeRevision = snapshot.runtime_revision || knownRuntimeRevision
    return snapshot
  } catch {
    return null
  }
}

async function connectRuntimeEventStream(): Promise<void> {
  if (!syncStarted || typeof EventSource === 'undefined') return
  if (eventSource) {
    eventSource.close()
    eventSource = null
  }
  try {
    const res: any = await axiosplus.post(apiPluginsPath('/runtime-events/ticket'))
    const payload = res?.data ?? res
    const ticket = String(payload?.ticket || '').trim()
    const streamPath = String(payload?.stream_path || apiPluginsPath('/runtime-events/stream')).trim()
    if (!ticket) return

    const url = `${streamPath}?ws_ticket=${encodeURIComponent(ticket)}`
    const es = new EventSource(url)
    eventSource = es

    es.onopen = () => {
      reconnectDelayMs = 1000
      // 建连或断线重连后立即复核版本快照，防止断线期间漏掉更新或撤权
      void reconcilePluginRuntimeState(true)
    }

    es.addEventListener('plugin_updated', (ev: MessageEvent) => {
      try {
        const data = JSON.parse(String(ev.data || '{}'))
        if (data?.plugin_id) {
          handlePluginUpdatedEvent(
            String(data.plugin_id),
            {
              version: String(data.version || ''),
              build_hash: String(data.build_hash || ''),
              api_compat_version: String(data.api_compat_version || '1'),
              frontend_ready: true,
            },
            String(data.reason || 'updated'),
          )
        }
      } catch {
        // 忽略非法载荷
      }
    })

    es.addEventListener('plugin_revoked', (ev: MessageEvent) => {
      try {
        const data = JSON.parse(String(ev.data || '{}'))
        handlePluginRevokedEvent({
          reason: String(data?.reason || 'plugin_revoked'),
          pluginId: data?.plugin_id ? String(data.plugin_id) : undefined,
          userId: data?.user_id ?? null,
        })
      } catch {
        // 忽略非法载荷
      }
    })

    es.onerror = () => {
      es.close()
      if (eventSource === es) eventSource = null
      if (!syncStarted) return
      if (reconnectTimer) clearTimeout(reconnectTimer)
      const wait = reconnectDelayMs
      reconnectDelayMs = Math.min(reconnectDelayMs * 2, 30000)
      reconnectTimer = setTimeout(() => {
        void connectRuntimeEventStream()
      }, wait)
    }
  } catch {
    if (!syncStarted) return
    if (reconnectTimer) clearTimeout(reconnectTimer)
    const wait = reconnectDelayMs
    reconnectDelayMs = Math.min(reconnectDelayMs * 2, 30000)
    reconnectTimer = setTimeout(() => {
      void connectRuntimeEventStream()
    }, wait)
  }
}

function handleVisibilityChange(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    void reconcilePluginRuntimeState(false)
  }
}

export function startPluginRuntimeSync(): void {
  if (syncStarted) return
  syncStarted = true

  if (typeof BroadcastChannel !== 'undefined' && !broadcastChannel) {
    try {
      broadcastChannel = new BroadcastChannel('tenon-plugin-runtime-sync')
      broadcastChannel.onmessage = (msg) => {
        const data = msg?.data
        if (!data || typeof data !== 'object') return
        if (data.type === 'plugin_updated' && data.pluginId && data.nextInfo) {
          handlePluginUpdatedEvent(data.pluginId, data.nextInfo, data.reason || 'broadcast', true)
        } else if (data.type === 'plugin_revoked' && data.event) {
          handlePluginRevokedEvent(data.event, true)
        }
      }
    } catch {
      broadcastChannel = null
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }
  void reconcilePluginRuntimeState(true)
  void connectRuntimeEventStream()
}

export function stopPluginRuntimeSync(): void {
  syncStarted = false
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (eventSource) {
    eventSource.close()
    eventSource = null
  }
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  }
  if (broadcastChannel) {
    broadcastChannel.close()
    broadcastChannel = null
  }
}
