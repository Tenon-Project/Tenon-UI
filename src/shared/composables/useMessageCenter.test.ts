import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive } from 'vue'

const mockStreams: Array<{
  connect: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
  emit: (ev: { type: 'unread' | 'newMessage'; data: number }) => void
}> = []

const mockUserState = reactive({
  id: 101 as number | null,
  userName: 'alice',
  $patch(partial: { id?: number | null; userName?: string }) {
    if ('id' in partial) mockUserState.id = partial.id ?? null
    if ('userName' in partial && partial.userName !== undefined) mockUserState.userName = partial.userName
  },
})

vi.mock('@/i18n', () => ({
  i18n: { global: { t: (k: string) => k } },
}))

vi.mock('@/scripts/utils/notice', () => ({
  default: { info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

vi.mock('vue3-eventbus', () => ({
  default: { emit: vi.fn(), on: vi.fn(), off: vi.fn() },
}))

vi.mock('@/shared/session/user', () => ({
  useSessionUserStore: () => mockUserState,
  currentUserSnapshot: () => ({ id: mockUserState.id, userName: mockUserState.userName }),
}))

vi.mock('@/shared/realtime/messageNotificationStream', () => ({
  createMessageNotificationStreamClient: vi.fn(() => {
    const handlers: Array<(ev: { type: 'unread' | 'newMessage'; data: number }) => void> = []
    const stream = {
      connect: vi.fn(),
      close: vi.fn(),
      onEvent: vi.fn((cb: (ev: { type: 'unread' | 'newMessage'; data: number }) => void) => {
        handlers.push(cb)
        return () => {}
      }),
      emit: (ev: { type: 'unread' | 'newMessage'; data: number }) => {
        for (const cb of handlers) cb(ev)
      },
    }
    mockStreams.push(stream)
    return stream
  }),
}))

vi.mock('@/shared/api/message', () => ({
  getUnreadCountApi: vi.fn().mockResolvedValue({ data: 3 }),
  getMessageMetaApi: vi.fn().mockResolvedValue({
    data: {
      categories: [],
      levels: [],
      channels: [],
      phoneBindingEnabled: false,
      canSend: true,
      canManageTemplates: true,
    },
  }),
  getListApi: vi.fn().mockResolvedValue({ data: { list: [], unread: 0 } }),
  readAllApi: vi.fn().mockResolvedValue({ status: 1 }),
}))

const JWT_A1 = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhMSJ9.sigA1'
const JWT_A2 = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhMiJ9.sigA2'
const JWT_B1 = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJiMSJ9.sigB1'

describe('useMessageCenter session boundary', () => {
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
    sessionStorage.clear()
    mockStreams.length = 0
    mockUserState.$patch({ id: 101, userName: 'alice' })
  })

  async function loadFreshModules() {
    const [{ tokenStorage }, { useMessageCenter }] = await Promise.all([
      import('@/shared/auth/tokenStorage'),
      import('./useMessageCenter'),
    ])
    return { tokenStorage, useMessageCenter }
  }

  it('keeps SSE alive on JWT renewal and resets + reconnects automatically on account switch', async () => {
    const { tokenStorage, useMessageCenter } = await loadFreshModules()
    tokenStorage.setTokens(JWT_A1, JWT_A1, false)

    const center = useMessageCenter()
    expect(center.phoneBindingEnabled.value).toBe(false)
    center.ensureStreamConnected()
    await center.refreshMeta(true)
    expect(mockStreams).toHaveLength(1)
    expect(center.meta.value.canSend).toBe(true)

    // 1. 同一用户 JWT 续期：不关闭旧连接、不清空状态
    tokenStorage.setTokens(JWT_A2, JWT_A2, false, { renewal: true })
    await nextTick()
    expect(mockStreams).toHaveLength(1)
    expect(mockStreams[0].close).not.toHaveBeenCalled()
    expect(center.meta.value.canSend).toBe(true)

    // 2. 页面保持挂载时切换账号：自动清空旧状态、关闭旧流、建立新流，并屏蔽旧流晚到事件
    tokenStorage.setTokens(JWT_B1, JWT_B1, false)
    mockUserState.$patch({ id: 202, userName: 'bob' })
    await nextTick()

    expect(mockStreams[0].close).toHaveBeenCalledTimes(1)
    expect(mockStreams).toHaveLength(2)
    expect(mockStreams[1].connect).toHaveBeenCalledTimes(1)
    expect(center.meta.value.canSend).toBe(false)
    expect(center.unreadCount.value).toBe(0)

    // 旧流晚到事件不得污染新账号未读数
    mockStreams[0].emit({ type: 'unread', data: 77 })
    expect(center.unreadCount.value).toBe(0)

    // 新流事件正常生效
    mockStreams[1].emit({ type: 'unread', data: 5 })
    expect(center.unreadCount.value).toBe(5)

    center.releaseStreamSubscriber()
  })

  it('exposes recent-message failures and clears the error after a successful retry', async () => {
    const { tokenStorage, useMessageCenter } = await loadFreshModules()
    const { getListApi } = await import('@/shared/api/message')
    tokenStorage.setTokens(JWT_A1, JWT_A1, false)

    const center = useMessageCenter()
    vi.mocked(getListApi).mockReset()
      .mockResolvedValue({ data: { list: [], unread: 0 } } as never)
      .mockRejectedValueOnce(new Error('offline'))
    await center.refreshRecent()

    expect(center.recentError.value).toBe(true)
    expect(center.recentMessages.value).toEqual([])

    vi.mocked(getListApi).mockResolvedValueOnce({
      data: { list: [{ id: 8, title: '任务完成', read: false }], unread: 3 },
    } as never)
    await center.refreshRecent()

    expect(center.recentError.value).toBe(false)
    expect(center.unreadCount.value).toBe(3)
    center.releaseStreamSubscriber()
  })

  it('loads unread messages when the all-messages response conflicts with the unread count', async () => {
    const { tokenStorage, useMessageCenter } = await loadFreshModules()
    const { getListApi } = await import('@/shared/api/message')
    tokenStorage.setTokens(JWT_A1, JWT_A1, false)

    const center = useMessageCenter()
    const unreadMessage = { id: 7, title: '节点告警', read: false }
    vi.mocked(getListApi).mockReset()
      .mockResolvedValue({ data: { list: [], unread: 0 } } as never)
      .mockResolvedValueOnce({ data: { list: [], unread: 3 } } as never)
      .mockResolvedValueOnce({ data: { list: [unreadMessage], unread: 3 } } as never)

    await center.refreshRecent()

    expect(getListApi).toHaveBeenNthCalledWith(1, { method: 'all', currentPage: 1, pageSize: 6 })
    expect(getListApi).toHaveBeenNthCalledWith(2, { method: 'unread', currentPage: 1, pageSize: 6 })
    expect(center.recentMessages.value).toEqual([unreadMessage])
    expect(center.recentError.value).toBe(false)
    center.releaseStreamSubscriber()
  })

  it('keeps reactive session watcher alive after initial caller effectScope unmounts and remounts', async () => {
    const { tokenStorage, useMessageCenter } = await loadFreshModules()
    tokenStorage.setTokens(JWT_A1, JWT_A1, false)

    // 首次组件作用域挂载后卸载（全新模块实例，确保 watcher 首次在 scope1 内创建）
    const scope1 = effectScope()
    let center1!: ReturnType<typeof useMessageCenter>
    scope1.run(() => {
      center1 = useMessageCenter()
      center1.ensureStreamConnected()
    })
    expect(mockStreams).toHaveLength(1)
    center1.releaseStreamSubscriber()
    scope1.stop()

    // 第二个组件作用域重新挂载并收到未读数
    const scope2 = effectScope()
    let center2!: ReturnType<typeof useMessageCenter>
    scope2.run(() => {
      center2 = useMessageCenter()
      center2.ensureStreamConnected()
    })
    expect(mockStreams).toHaveLength(2)
    mockStreams[1].emit({ type: 'unread', data: 9 })
    expect(center2.unreadCount.value).toBe(9)

    // 切号后 detached watcher 依然生效：清空旧状态、关闭旧流、建立第 3 条流
    tokenStorage.setTokens(JWT_B1, JWT_B1, false)
    mockUserState.$patch({ id: 202, userName: 'bob' })
    await nextTick()

    expect(mockStreams[1].close).toHaveBeenCalledTimes(1)
    expect(mockStreams).toHaveLength(3)
    expect(mockStreams[2].connect).toHaveBeenCalledTimes(1)
    expect(center2.unreadCount.value).toBe(0)

    center2.releaseStreamSubscriber()
    scope2.stop()
  })
})
