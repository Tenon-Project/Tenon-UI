import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const mocks = vi.hoisted(() => ({
  guardRequests: vi.fn(),
  hasPermission: vi.fn(() => true),
}))

vi.mock('@/shared/api/guard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api/guard')>()
  return {
    ...actual,
    guardRequests: (...args: Parameters<typeof actual.guardRequests>) => mocks.guardRequests(...args),
  }
})

vi.mock('@/shared/session/user', () => ({
  hasPermission: () => mocks.hasPermission(),
}))

vi.mock('@/views/guard/composables/useGuardRealtime', () => ({
  useGuardRealtime: vi.fn(),
}))

import GuardInboxBell from './GuardInboxBell.vue'

describe('GuardInboxBell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.hasPermission.mockReturnValue(true)
    mocks.guardRequests.mockResolvedValue({
      total: 1,
      page: 1,
      page_size: 5,
      items: [
        {
          id: 'req-bell-1',
          kind_id: 'cluster.maintenance.run',
          requester_user_id: 1,
          scope_kind: 'system',
          scope_id: 'cluster_maintenance',
          risk: 3,
          revision: 1,
          payload_hash: 'h-bell',
          status: 'pending',
          current_stage: 0,
          summary: '滚动维护审批',
          created_at: '2026-12-13T08:00:00Z',
          updated_at: '2026-12-13T08:00:00Z',
          decided_at: null,
          stages: [],
          preview: {
            version: 2,
            headline: { action: 'run', object_kind: 'node', count: 4, object_label: 'edge-cluster' },
            blocks: [],
          },
        },
      ],
    })
  })

  it('loads pending items and renders GuardCompactRow entries inside menu', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/guard', name: 'guardCenter', component: { template: '<div />' } },
      ],
    })
    await router.push('/')
    await router.isReady()

    const wrapper = mount(GuardInboxBell, {
      global: {
        plugins: [createVuetify(), createAgentCoreI18n('zh-CN'), router],
        stubs: {
          'v-menu': {
            template: '<div><slot name="activator" :props="{}" /><div class="menu-body"><slot /></div></div>',
          },
        },
      },
    })

    await flushPromises()

    expect(mocks.guardRequests).toHaveBeenCalledWith({ box: 'inbox', page: 1, pageSize: 5 })
    const row = wrapper.find('[data-test="guard-compact-row"]')
    expect(row.exists()).toBe(true)
    expect(row.find('[data-test="compact-risk-dot"]').exists()).toBe(true)
    expect(row.find('[data-test="compact-title"]').text()).toContain('edge-cluster')
    expect(row.find('[data-test="compact-meta"]').exists()).toBe(false)
    expect(row.find('[data-test="compact-risk-text"]').exists()).toBe(false)

    await row.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('guardCenter')
    expect(router.currentRoute.value.query).toEqual({ request: 'req-bell-1' })
  })
})
