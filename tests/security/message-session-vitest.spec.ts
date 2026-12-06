import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { authenticationRevision, tokenStorage } from '@/shared/auth/tokenStorage'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'
import type { MessageNotifyEvent } from '@/shared/realtime/messageNotificationStream'

const mocks = vi.hoisted(() => ({
  store: { id: 1 as number | null },
  streams: [] as Array<{ closed: boolean; emit: (event: MessageNotifyEvent) => void }>,
  list: vi.fn(),
  meta: vi.fn(),
}))

vi.mock('@/shared/session/user', () => ({
  useSessionUserStore: () => mocks.store,
  currentUserSnapshot: () => ({ id: mocks.store.id }),
}))
vi.mock('@/scripts/utils/notice', () => ({ default: { info: vi.fn() } }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (key: string) => key } } }))
vi.mock('@/shared/api/message', () => ({
  getListApi: mocks.list,
  getMessageMetaApi: mocks.meta,
  getUnreadCountApi: vi.fn().mockResolvedValue({ data: 3 }),
  readAllApi: vi.fn().mockResolvedValue({}),
}))
vi.mock('@/shared/realtime/messageNotificationStream', () => ({
  createMessageNotificationStreamClient: () => {
    let listener: (event: MessageNotifyEvent) => void = () => undefined
    const stream = {
      closed: false,
      connect: vi.fn(),
      close() { stream.closed = true },
      onEvent(handler: (event: MessageNotifyEvent) => void) { listener = handler },
      emit(event: MessageNotifyEvent) { listener(event) },
    }
    mocks.streams.push(stream)
    return stream
  },
}))

describe('消息中心会话隔离', () => {
  let center: ReturnType<typeof useMessageCenter>

  beforeEach(() => {
    mocks.store = reactive(mocks.store)
    mocks.store.id = 1
    localStorage.clear()
    sessionStorage.clear()
    mocks.streams.length = 0
    tokenStorage.setTokens('a.access.signature', 'a.refresh.signature', true)
    center = useMessageCenter()
    center.ensureStreamConnected()
    mocks.list.mockResolvedValue({ data: { list: [{ id: 11, content: 'A 的消息' }], unread: 3 } })
    mocks.meta.mockResolvedValue({ data: { categories: [], canSend: true, canManageTemplates: true } })
  })

  afterEach(() => {
    center.releaseStreamSubscriber()
    tokenStorage.clear()
  })

  it('JWT 续期保留原流与已加载消息', async () => {
    await center.refreshRecent()
    const revision = authenticationRevision.value
    tokenStorage.setTokens('renewed.access.signature', 'renewed.refresh.signature', undefined, { renewal: true })
    expect(authenticationRevision.value).toBe(revision)
    expect(mocks.streams).toHaveLength(1)
    expect(mocks.streams[0].closed).toBe(false)
    expect(center.recentMessages.value[0].content).toBe('A 的消息')
  })

  it('切号立即清空消息和管理入口，自动建连并拒绝旧流事件', async () => {
    await center.refreshRecent()
    await center.refreshMeta()
    const old = mocks.streams[0]
    tokenStorage.setTokens('b.access.signature', 'b.refresh.signature', true)
    mocks.store.id = 2
    await nextTick()
    expect(old.closed).toBe(true)
    expect(mocks.streams.at(-1)?.closed).toBe(false)
    expect(center.recentMessages.value).toEqual([])
    expect(center.meta.value.canSend).toBe(false)
    expect(center.meta.value.canManageTemplates).toBe(false)
    old.emit({ type: 'unread', data: 77 })
    expect(center.unreadCount.value).toBe(0)
    mocks.streams.at(-1)?.emit({ type: 'unread', data: 4 })
    expect(center.unreadCount.value).toBe(4)
  })

  it('同账号重新登录也隔离前一登录会话', async () => {
    const old = mocks.streams[0]
    tokenStorage.setTokens('next.access.signature', 'next.refresh.signature', true)
    await nextTick()
    expect(old.closed).toBe(true)
    old.emit({ type: 'unread', data: 77 })
    expect(center.unreadCount.value).toBe(0)
  })

  it('跨标签页认证变化无需刷新即可关闭旧流', async () => {
    const old = mocks.streams[0]
    localStorage.setItem('authSessionEpoch', 'external-login')
    window.dispatchEvent(new StorageEvent('storage', { key: 'authSessionEpoch' }))
    await nextTick()
    expect(old.closed).toBe(true)
    expect(mocks.streams.at(-1)?.closed).toBe(false)
    old.emit({ type: 'unread', data: 77 })
    expect(center.unreadCount.value).toBe(0)
  })

  it('切号拒绝尚未完成的旧列表请求', async () => {
    const pending = Promise.withResolvers<{ data: { list: Array<{ id: number }>; unread: number } }>()
    mocks.list.mockReturnValueOnce(pending.promise)
    const request = center.refreshRecent()
    tokenStorage.setTokens('b.access.signature', 'b.refresh.signature', true)
    pending.resolve({ data: { list: [{ id: 99 }], unread: 99 } })
    await request
    expect(center.recentMessages.value).toEqual([])
    expect(center.unreadCount.value).toBe(0)
  })

  it('登出关闭连接并拒绝旧事件', async () => {
    const old = mocks.streams[0]
    tokenStorage.clear()
    await nextTick()
    expect(old.closed).toBe(true)
    old.emit({ type: 'unread', data: 77 })
    expect(center.unreadCount.value).toBe(0)
  })
})
