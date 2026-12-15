import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const routeState = reactive({ query: {} as Record<string, unknown> })
let presetResult: { preset: string } | 'reject' = { preset: 'personal' }
let confirmationsResult: Array<Record<string, unknown>> = []

const routerPush = vi.fn()

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
  useRouter: () => ({ push: routerPush }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, locale: 'zh-CN' }),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: () => true,
  useSessionUserStore: () => ({ id: 2 }),
}))

vi.mock('@/views/guard/composables/useGuardRealtime', () => ({
  useGuardRealtime: () => ({ scheduleRefresh: vi.fn() }),
}))

vi.mock('@/shared/api/users', () => ({
  default: { search: vi.fn().mockResolvedValue([]) },
}))

vi.mock('@/shared/api/guard', () => ({
  guardCenterMeta: vi.fn(async () => {
    if (presetResult === 'reject') throw new Error('meta unavailable')
    return presetResult
  }),
  guardConfirmations: vi.fn(async () => ({ items: confirmationsResult, total: confirmationsResult.length, page: 1, page_size: 100 })),
  guardRequests: vi.fn(async () => ({ items: [], total: 0, page: 1, page_size: 20 })),
  guardCancelConfirmation: vi.fn(async () => undefined),
  guardReissueConfirmationLink: vi.fn(async () => ({ ticket: 'tok-123', url: '/guard/act/tok-123', expires_in_seconds: 900 })),
  guardGrants: vi.fn(async () => []),
  guardNudge: vi.fn(),
  guardRequestDetail: vi.fn(),
  guardRevokeGrant: vi.fn(),
  guardVote: vi.fn(),
  guardBatchVote: vi.fn(),
  guardTransfer: vi.fn(),
  guardCosign: vi.fn(),
  guardRevise: vi.fn(),
  guardWithdraw: vi.fn(),
  guardComment: vi.fn(),
  guardBreakGlass: vi.fn(),
  guardPluginCardUi: vi.fn(),
}))

import GuardCenter from '@/views/guard/GuardCenter.vue'
import {
  guardCancelConfirmation,
  guardReissueConfirmationLink,
  guardCenterMeta,
  guardConfirmations,
  guardRequestDetail,
  guardRequests,
} from '@/shared/api/guard'

const confirmationRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'c-1',
  kind_id: 'demo.action',
  status: 'challenged',
  risk: 4,
  strength: 'type_phrase',
  mode: 'async',
  summary: '删除示例资源',
  payload_hash: 'h',
  created_at: '2026-12-12T01:37:08Z',
  confirmed_at: null,
  cooldown_until: null,
  result: {},
  undo_status: '',
  preview: { blocks: [] },
  can_cancel: true,
  can_reissue: true,
  ...overrides,
})

function mountCenter() {
  return mount(GuardCenter, {
    global: {
      plugins: [createVuetify()],
      mocks: { $t: (key: string) => key },
      stubs: { GuardProgress: true, GuardResourcePanel: true, GuardValueEditor: true, VNavigationDrawer: true },
    },
  })
}

describe('审批中心首次加载（E42 回归）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    routeState.query = {}
    presetResult = { preset: 'personal' }
    confirmationsResult = []
  })

  it('personal 预设下首次进入应加载确认记录，而不是停在 inbox', async () => {
    confirmationsResult = [confirmationRow()]
    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()

    expect(guardCenterMeta).toHaveBeenCalledTimes(1)
    // 旧实现是 fire-and-forget 的 .then：meta 未返回时首个 load() 按 inbox 分派，
    // 之后 tab 切换又被 initialTabResolved 守卫吞掉，确认记录永不加载。
    expect(guardConfirmations).toHaveBeenCalledWith({ page: 1, pageSize: 100 }, expect.any(AbortSignal))
    expect(wrapper.text()).toContain('删除示例资源')
  })

  it('personal 预设隐藏团队审批 tab', async () => {
    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('guard.tabs.confirmations')
    expect(text).not.toContain('guard.tabs.inbox')
    expect(text).not.toContain('guard.tabs.mine')
  })

  it('团队预设保持 inbox 并加载审批列表', async () => {
    presetResult = { preset: 'team' }
    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()

    expect(guardRequests).toHaveBeenCalledWith(
      expect.objectContaining({ box: 'inbox' }),
      expect.any(AbortSignal),
    )
    expect(guardConfirmations).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('guard.tabs.inbox')
  })

  it('切换标签后不显示前一个列表请求的晚到错误', async () => {
    presetResult = { preset: 'team' }
    let rejectOld!: (reason: Error) => void
    vi.mocked(guardRequests).mockImplementationOnce(() => new Promise((_, reject) => {
      rejectOld = reject
    }))
    const wrapper = mountCenter()
    await flushPromises()
    const signal = vi.mocked(guardRequests).mock.calls[0][1]
    const mine = wrapper.findAll('[role="tab"]').find(tab => tab.text().includes('guard.tabs.mine'))!
    await mine.trigger('click')
    await flushPromises()

    expect(guardRequests).toHaveBeenLastCalledWith(expect.objectContaining({ box: 'mine' }), expect.any(AbortSignal))
    expect(signal?.aborted).toBe(true)
    rejectOld(new Error('上一标签加载失败'))
    await flushPromises()
    expect(wrapper.text()).not.toContain('上一标签加载失败')
    wrapper.unmount()
  })

  it('route.query.confirmation 存在时直接进入确认记录（与预设无关）', async () => {
    presetResult = { preset: 'team' }
    routeState.query = { confirmation: 'c-1' }
    mountCenter()
    await flushPromises()
    await flushPromises()

    expect(guardConfirmations).toHaveBeenCalledWith({ page: 1, pageSize: 100 }, expect.any(AbortSignal))
  })

  it('center-meta 失败时按非个人预设降级展示', async () => {
    presetResult = 'reject'
    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('guard.tabs.inbox')
    expect(guardRequests).toHaveBeenCalledWith(
      expect.objectContaining({ box: 'inbox' }),
      expect.any(AbortSignal),
    )
  })
})

describe('确认记录取消', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    routeState.query = {}
    presetResult = { preset: 'personal' }
    confirmationsResult = [confirmationRow()]
  })

  it('仅待确认记录显示确认截止时间', async () => {
    confirmationsResult = [
      confirmationRow({ challenge_expires_at: '2026-12-12T01:52:08Z' }),
      confirmationRow({ id: 'c-2', status: 'cancelled', challenge_expires_at: '2026-12-12T01:53:08Z' }),
    ]
    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()
    expect(wrapper.text().match(/guard\.confirmBy/g)).toHaveLength(1)
    wrapper.unmount()
  })

  it('can_cancel 的行渲染取消按钮，点击后调用取消接口', async () => {
    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()

    const buttons = wrapper.findAll('button').filter((b) => b.text().includes('common.actions.cancel'))
    expect(buttons.length).toBe(1)
    await buttons[0].trigger('click')
    await flushPromises()

    expect(guardCancelConfirmation).toHaveBeenCalledWith('c-1')
  })

  it('can_cancel 为 false 的行不渲染取消按钮', async () => {
    confirmationsResult = [confirmationRow({ can_cancel: false })]
    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()

    const buttons = wrapper.findAll('button').filter((b) => b.text().includes('common.actions.cancel'))
    expect(buttons.length).toBe(0)
  })

  it('route.query.request 存在或变更时自动调用 guardRequestDetail 加载详情', async () => {
    presetResult = { preset: 'team' }
    routeState.query = { request: 'req-init-1' }
    vi.mocked(guardRequestDetail).mockResolvedValue({
      id: 'req-init-1',
      kind_id: 'cluster.command.execute',
      requester_user_id: 2,
      scope_kind: 'group',
      scope_id: '1',
      risk: 2,
      revision: 1,
      payload_hash: 'h1',
      status: 'pending',
      current_stage: 0,
      summary: '初始请求',
      created_at: '2026-12-13T08:00:00Z',
      updated_at: '2026-12-13T08:00:00Z',
      decided_at: null,
      stages: [],
    })

    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()

    expect(guardRequestDetail).toHaveBeenCalledWith('req-init-1', expect.any(AbortSignal))

    routeState.query = { request: 'req-next-2' }
    await flushPromises()
    await flushPromises()

    expect(guardRequestDetail).toHaveBeenCalledWith('req-next-2', expect.any(AbortSignal))
    wrapper.unmount()
  })

  it('can_reissue=true 的待确认记录支持点击重签离线链接并跳转（U-13）', async () => {
    confirmationsResult = [confirmationRow({ id: 'c-reissue', can_reissue: true })]
    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()

    const btn = wrapper.findAll('button').find(item => item.text().includes('guard.reissueLink'))
    expect(btn).toBeTruthy()
    await btn!.trigger('click')
    await flushPromises()

    expect(guardReissueConfirmationLink).toHaveBeenCalledWith('c-reissue')
    expect(routerPush).toHaveBeenCalledWith('/guard/act/tok-123')
    wrapper.unmount()
  })
})
