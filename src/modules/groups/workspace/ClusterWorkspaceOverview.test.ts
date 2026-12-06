import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { computed, ref } from 'vue'

import {
  CLUSTER_WORKSPACE_CONTEXT,
  type ClusterWorkspaceContext,
} from './context'

const mocks = vi.hoisted(() => ({
  getWorkspaceOverview: vi.fn(),
  navigate: vi.fn(async () => undefined),
  selectGroup: vi.fn(async () => undefined),
  hasPermission: vi.fn((permission?: unknown) => {
    void permission
    return true
  }),
}))

vi.mock('@/shared/api/node_group', () => ({
  default: { getWorkspaceOverview: mocks.getWorkspaceOverview },
}))
vi.mock('@/shared/session/user', () => ({
  hasPermission: (permission: unknown) => mocks.hasPermission(permission),
}))

import ClusterWorkspaceOverview from './ClusterWorkspaceOverview.vue'

enableAutoUnmount(afterEach)

const stubs = {
  VIcon: { template: '<i><slot /></i>' },
  VBtn: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' },
  VAlert: { template: '<div role="alert"><slot /></div>' },
  VChip: { template: '<span><slot /></span>' },
  VProgressCircular: { template: '<span data-testid="loading" />' },
}

function workspace(): ClusterWorkspaceContext {
  const groups = ref([{ id: 7, name: 'production-gpu' }])
  const selectedGroupId = ref<number | null>(7)
  return {
    groups,
    selectedGroupId,
    selectedGroup: computed(() => groups.value.find(group => group.id === selectedGroupId.value) ?? null),
    selectedGroupSummary: ref({ memberCount: 0, onlineCount: 0, loading: false }),
    loadingGroups: ref(false),
    reloadGroups: vi.fn(async () => undefined),
    selectGroup: mocks.selectGroup,
    navigate: mocks.navigate,
  }
}

function overviewPayload() {
  return {
    data: {
      summary: {
        group_count: 1, healthy_group_count: 0, warning_group_count: 1, critical_group_count: 0,
        node_count: 12, online_node_count: 11, gpu_total: 8, gpu_busy: 6, active_task_count: 2,
      },
      clusters: [{
        group_id: 7, group_name: 'production-gpu', group_desc: 'GPU inference', group_leader: 'admin', health: 'warning',
        member_count: 12, online_count: 11, cpu_usage: 72.4, memory_usage: 65.1, disk_usage: 44.5,
        gpu_total: 8, gpu_busy: 6, warning_count: 2, maintenance_count: 0, active_task_count: 2, last_telemetry_at: '2026-08-13T08:30:00+08:00',
      }],
      attention: [{ kind: 'alarm', level: 'warning', group_id: 7, group_name: 'production-gpu', count: 2, message: '2 条未恢复告警' }],
    },
  }
}

describe('ClusterWorkspaceOverview', () => {
  it('renders operational facts without duplicating the selected target or guidance cards', async () => {
    mocks.getWorkspaceOverview.mockResolvedValueOnce(overviewPayload())
    const wrapper = mount(ClusterWorkspaceOverview, {
      global: {
        mocks: { $t: (key: string) => key },
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspace() },
        stubs,
      },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('production-gpu')
    expect(wrapper.text()).toContain('11/12')
    expect(wrapper.text()).toContain('6/8')
    expect(wrapper.text()).toContain('2 条未恢复告警')
    expect(wrapper.text()).not.toContain('clusterWorkspace.overview.persistenceTitle')
    expect(wrapper.find('.cluster-overview__focus').exists()).toBe(false)
    expect(wrapper.find('.cluster-overview__flow').exists()).toBe(false)
    expect(wrapper.find('h1').text()).toBe('clusterWorkspace.sections.overview.label')
    expect(wrapper.find('table').exists()).toBe(true)
  })

  it('keeps an explicit retry state when the overview API cannot be read', async () => {
    mocks.getWorkspaceOverview.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mount(ClusterWorkspaceOverview, {
      global: {
        mocks: { $t: (key: string) => key },
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspace() },
        stubs,
      },
    })
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toContain('clusterWorkspace.overview.loadError')
  })
})
