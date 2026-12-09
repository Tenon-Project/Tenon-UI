import { computed, effectScope, ref, watch, type EffectScope } from 'vue'
import bus from 'vue3-eventbus'
import bus_constant from '@/scripts/constant/bus_constant'
import notice from '@/scripts/utils/notice'
import { i18n } from '@/i18n'
import { authenticationRevision, tokenStorage } from '@/shared/auth/tokenStorage'
import { currentUserSnapshot, useSessionUserStore } from '@/shared/session/user'
import { unwrapApiResponse } from '@/shared/api/response'
import {
  getListApi,
  getMessageMetaApi,
  getUnreadCountApi,
  readAllApi,
  type MessageCategoryMeta,
  type MessageItem,
  type MessageMetaResponse,
} from '@/shared/api/message'
import {
  createMessageNotificationStreamClient,
  type MessageNotificationStreamClient,
  type MessageNotifyEvent,
} from '@/shared/realtime/messageNotificationStream'

const emptyMeta = (): MessageMetaResponse => ({
  categories: [],
  levels: [],
  channels: [],
  phoneBindingEnabled: false,
  canSend: false,
  canManageTemplates: false,
})

const unreadCount = ref<number>(0)
const recentMessages = ref<MessageItem[]>([])
const recentLoading = ref<boolean>(false)
const recentError = ref<boolean>(false)
const meta = ref<MessageMetaResponse>(emptyMeta())
const metaLoaded = ref<boolean>(false)

let sseClient: MessageNotificationStreamClient | null = null
let activeSubscribers = 0
let boundSessionKey = ''
let sessionEpoch = 0
let sessionWatcherScope: EffectScope | null = null
const realtimeListeners = new Set<(event: MessageNotifyEvent) => void>()

const defaultCategoryFallback: Record<string, { icon: string; color: string }> = {
  system: { icon: 'mdi-cog-outline', color: 'primary' },
  announcement: { icon: 'mdi-bullhorn-outline', color: 'info' },
  'node.alert': { icon: 'mdi-server-network-off', color: 'error' },
  'cluster.task': { icon: 'mdi-playlist-check', color: 'warning' },
  security: { icon: 'mdi-shield-alert-outline', color: 'warning' },
  plugin: { icon: 'mdi-puzzle-outline', color: 'secondary' },
}

function resolveSessionKey(): string {
  const token = tokenStorage.getAccess() || ''
  if (!token) return ''
  const snapshot = currentUserSnapshot()
  const uid = snapshot?.id ? String(snapshot.id) : ''
  const sessionId = tokenStorage.getSessionId() || ''
  return `user:${uid}|session:${sessionId}`
}

function resetMessageCenterState() {
  sessionEpoch += 1
  unreadCount.value = 0
  recentMessages.value = []
  recentLoading.value = false
  recentError.value = false
  meta.value = emptyMeta()
  metaLoaded.value = false
  boundSessionKey = ''
  if (sseClient) {
    sseClient.close()
    sseClient = null
  }
}

function openStreamForSession(expectedEpoch: number, expectedKey: string) {
  if (!expectedKey || sseClient) return
  const client = createMessageNotificationStreamClient()
  client.onEvent((event) => {
    if (expectedEpoch !== sessionEpoch || resolveSessionKey() !== expectedKey) {
      return
    }
    handleStreamEvent(event)
  })
  client.connect()
  sseClient = client
}

function syncSessionBoundary(): string {
  const nextKey = resolveSessionKey()
  if (nextKey !== boundSessionKey) {
    resetMessageCenterState()
    boundSessionKey = nextKey
    if (nextKey && activeSubscribers > 0 && !sseClient) {
      openStreamForSession(sessionEpoch, nextKey)
    }
  }
  return nextKey
}

function ensureSessionWatcher() {
  if (sessionWatcherScope) return
  if (typeof useSessionUserStore !== 'function') return
  const userStore = useSessionUserStore()
  if (!userStore) return
  sessionWatcherScope = effectScope(true)
  sessionWatcherScope.run(() => {
    watch(
      () => [authenticationRevision.value, userStore.id],
      () => {
        syncSessionBoundary()
      },
    )
  })
}

function handleStreamEvent(event: MessageNotifyEvent) {
  if (!resolveSessionKey()) return
  const nextCount = Number.isSafeInteger(event.data) ? event.data : 0
  unreadCount.value = Math.max(0, nextCount)
  if (event.type === 'newMessage') {
    notice.info(String(i18n.global.t('header.user.newMessage')))
    bus.emit(bus_constant.UPDATE_MESSAGE, unreadCount.value)
  }
  for (const listener of realtimeListeners) {
    try {
      listener(event)
    } catch {
      // ignore listener errors
    }
  }
}

function ensureStreamConnected() {
  ensureSessionWatcher()
  const key = syncSessionBoundary()
  activeSubscribers += 1
  if (!key || sseClient) return
  openStreamForSession(sessionEpoch, key)
}

function releaseStreamSubscriber() {
  activeSubscribers = Math.max(0, activeSubscribers - 1)
  if (activeSubscribers === 0) {
    resetMessageCenterState()
  }
}

async function refreshUnread(): Promise<number> {
  const key = syncSessionBoundary()
  if (!key) return 0
  const epoch = sessionEpoch
  try {
    const res = await getUnreadCountApi()
    if (epoch !== sessionEpoch) return unreadCount.value
    const value = unwrapApiResponse<unknown>(res)
    const count = typeof value === 'number' ? value : 0
    unreadCount.value = Math.max(0, count)
    return unreadCount.value
  } catch {
    return epoch === sessionEpoch ? unreadCount.value : 0
  }
}

async function refreshMeta(force = false): Promise<MessageMetaResponse> {
  const key = syncSessionBoundary()
  if (!key) return emptyMeta()
  if (metaLoaded.value && !force) return meta.value
  const epoch = sessionEpoch
  try {
    const res = await getMessageMetaApi()
    if (epoch !== sessionEpoch) return meta.value
    const payload = unwrapApiResponse<Partial<MessageMetaResponse>>(res)
    if (payload && typeof payload === 'object') {
      meta.value = {
        categories: Array.isArray(payload.categories) ? payload.categories : [],
        levels: Array.isArray(payload.levels) ? payload.levels : [],
        channels: Array.isArray(payload.channels) ? payload.channels : [],
        phoneBindingEnabled: Boolean(payload.phoneBindingEnabled),
        canSend: Boolean(payload.canSend),
        canManageTemplates: Boolean(payload.canManageTemplates),
      }
      metaLoaded.value = true
    }
  } catch {
    if (epoch === sessionEpoch) {
      meta.value = emptyMeta()
      metaLoaded.value = false
    }
  }
  return meta.value
}

async function refreshRecent(limit = 6): Promise<MessageItem[]> {
  const key = syncSessionBoundary()
  if (!key) return []
  const epoch = sessionEpoch
  recentLoading.value = true
  recentError.value = false
  try {
    const res = await getListApi({ method: 'all', currentPage: 1, pageSize: limit })
    if (epoch !== sessionEpoch) return []
    let data = unwrapApiResponse<{ list?: MessageItem[]; unread?: number }>(res)
    if (!Array.isArray(data?.list)) throw new Error('Invalid recent-message response')
    let messages = data.list
    if (data.list.length === 0 && Number(data.unread) > 0) {
      const unreadRes = await getListApi({ method: 'unread', currentPage: 1, pageSize: limit })
      if (epoch !== sessionEpoch) return []
      const unreadData = unwrapApiResponse<{ list?: MessageItem[]; unread?: number }>(unreadRes)
      if (!Array.isArray(unreadData?.list)) throw new Error('Invalid unread-message response')
      if (unreadData.list.length === 0) throw new Error('Unread count does not match message list')
      messages = unreadData.list
      data = unreadData
    }
    recentMessages.value = messages
    if (typeof data?.unread === 'number') {
      unreadCount.value = Math.max(0, data.unread)
    }
    return recentMessages.value
  } catch {
    if (epoch === sessionEpoch) {
      recentError.value = true
    }
    return []
  } finally {
    if (epoch === sessionEpoch) {
      recentLoading.value = false
    }
  }
}

async function markAllReadGlobal(): Promise<boolean> {
  const key = syncSessionBoundary()
  if (!key) return false
  const epoch = sessionEpoch
  await readAllApi()
  if (epoch !== sessionEpoch) return false
  unreadCount.value = 0
  recentMessages.value = recentMessages.value.map((item) => ({ ...item, read: true }))
  bus.emit(bus_constant.UPDATE_MESSAGE, 0)
  return true
}

function setUnreadCount(value: number) {
  syncSessionBoundary()
  unreadCount.value = Math.max(0, value)
}

function adjustUnreadDelta(delta: number) {
  syncSessionBoundary()
  unreadCount.value = Math.max(0, unreadCount.value + delta)
}

function markRecentReadLocally(id: number) {
  syncSessionBoundary()
  const target = recentMessages.value.find((item) => item.id === id)
  if (target && !target.read) {
    target.read = true
    adjustUnreadDelta(-1)
  }
}

function subscribeRealtime(listener: (event: MessageNotifyEvent) => void): () => void {
  realtimeListeners.add(listener)
  return () => {
    realtimeListeners.delete(listener)
  }
}

function resolveCategoryMeta(categoryId: string): {
  id: string
  label: string
  icon: string
  color: string
} {
  const found: MessageCategoryMeta | undefined = meta.value.categories.find((c) => c.id === categoryId)
  if (found) {
    const translated = found.labelKey ? String(i18n.global.t(found.labelKey)) : ''
    const label = found.label || (translated && translated !== found.labelKey ? translated : found.id)
    return {
      id: found.id,
      label,
      icon: found.icon || 'mdi-bell-outline',
      color: found.color || 'primary',
    }
  }
  const fallback = defaultCategoryFallback[categoryId] || { icon: 'mdi-bell-outline', color: 'primary' }
  return {
    id: categoryId || 'system',
    label: categoryId || 'system',
    icon: fallback.icon,
    color: fallback.color,
  }
}

export function useMessageCenter() {
  ensureSessionWatcher()
  return {
    unreadCount,
    hasUnread: computed(() => unreadCount.value > 0),
    recentMessages,
    recentLoading,
    recentError,
    meta,
    metaLoaded,
    phoneBindingEnabled: computed(() => Boolean(meta.value.phoneBindingEnabled)),
    ensureStreamConnected,
    releaseStreamSubscriber,
    resetMessageCenterState,
    refreshUnread,
    refreshMeta,
    refreshRecent,
    markAllReadGlobal,
    setUnreadCount,
    adjustUnreadDelta,
    markRecentReadLocally,
    subscribeRealtime,
    resolveCategoryMeta,
  }
}
