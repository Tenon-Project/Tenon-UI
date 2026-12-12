import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const routeState = { query: {} as Record<string, unknown> }
let presetResult: { preset: string } | 'reject' = { preset: 'personal' }
let confirmationsResult: Array<Record<string, unknown>> = []

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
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
}))

import GuardCenter from '@/views/guard/GuardCenter.vue'
import {
  guardCancelConfirmation,
  guardCenterMeta,
  guardConfirmations,
  guardRequests,
} from '@/shared/api/guard'

const confirmationRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'c-1',
  kind_id: 'plugin:training-core/dataset_delete',
  status: 'challenged',
  risk: 4,
  strength: 'type_phrase',
  mode: 'async',
  summary: '删除数据集：demo',
  payload_hash: 'h',
  created_at: '2026-12-12T01:37:08Z',
  confirmed_at: null,
  cooldown_until: null,
  result: {},
  undo_status: '',
  preview: { blocks: [] },
  can_cancel: true,
  ...overrides,
})

function mountCenter() {
  return mount(GuardCenter, {
    global: {
      plugins: [createVuetify()],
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
    expect(guardConfirmations).toHaveBeenCalledWith({ page: 1, pageSize: 100 })
    expect(wrapper.text()).toContain('删除数据集：demo')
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
    )
    expect(guardConfirmations).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('guard.tabs.inbox')
  })

  it('route.query.confirmation 存在时直接进入确认记录（与预设无关）', async () => {
    presetResult = { preset: 'team' }
    routeState.query = { confirmation: 'c-1' }
    mountCenter()
    await flushPromises()
    await flushPromises()

    expect(guardConfirmations).toHaveBeenCalledWith({ page: 1, pageSize: 100 })
  })

  it('center-meta 失败时按非个人预设降级展示', async () => {
    presetResult = 'reject'
    const wrapper = mountCenter()
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('guard.tabs.inbox')
    expect(guardRequests).toHaveBeenCalledWith(
      expect.objectContaining({ box: 'inbox' }),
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
})
