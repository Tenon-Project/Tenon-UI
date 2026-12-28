import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick, reactive, ref } from 'vue'
import { WORKSPACE_ROUTE_LOADING } from '@/shared/layout/workspaceRouteLoading'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  getGroups: vi.fn(),
  getGroupInfo: vi.fn(),
  hasPermission: vi.fn((permission?: unknown) => {
    void permission
    return true
  }),
}))

const currentRoute = reactive({
  name: 'clusterTask',
  query: { group_id: '2', search: 'nightly' } as Record<string, string>,
})

vi.mock('vue-router', () => ({
  useRoute: () => currentRoute,
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}))

vi.mock('@/shared/api/node_group', () => ({
  default: {
    getNodeGroupListApi: (...args: unknown[]) => mocks.getGroups(...args),
    get_group_info: (...args: unknown[]) => mocks.getGroupInfo(...args),
  },
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: (...args: unknown[]) => mocks.hasPermission(...args),
}))

import ClusterWorkspaceFrame from './ClusterWorkspaceFrame.vue'

enableAutoUnmount(afterEach)

const stubs = {
  'router-view': { template: '<div data-testid="workspace-view" />' },
  'v-icon': { template: '<i />' },
  'v-select': {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template: '<select data-testid="group-select"><option v-for="item in items" :key="item.value" :value="item.value">{{ item.title }}</option></select>',
  },
  'v-btn': {
    props: ['disabled'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  'v-progress-circular': { template: '<span data-testid="loading" />' },
  'v-skeleton-loader': { template: '<div />' },
  'v-alert': { template: '<div role="alert"><slot /></div>' },
}

describe('ClusterWorkspaceFrame', () => {
  beforeEach(() => {
    localStorage.clear()
    currentRoute.name = 'clusterTask'
    currentRoute.query = { group_id: '2', search: 'nightly' }
    mocks.push.mockReset()
    mocks.replace.mockReset()
    mocks.getGroups.mockReset()
    mocks.getGroupInfo.mockReset()
    mocks.hasPermission.mockReset()
    mocks.hasPermission.mockReturnValue(true)
    mocks.getGroups.mockResolvedValue({
      data: {
        list: [
          { group_id: 1, group_name: '边缘集群' },
          { group_id: 2, group_name: '核心集群' },
        ],
        currentPage: 1,
        maxPage: 1,
      },
    })
    mocks.getGroupInfo.mockResolvedValue({
      data: {
        node_list: [
          { uuid: 'node-1', name: 'node-1', online: true },
          { uuid: 'node-2', name: 'node-2', online: false },
        ],
      },
    })
  })

  it('shows a local loading skeleton without unmounting the selected target and rail', async () => {
    const loading = ref(false)
    const wrapper = mount(ClusterWorkspaceFrame, { global: {
      stubs, provide: { [WORKSPACE_ROUTE_LOADING as symbol]: loading }, mocks: { $t: (key: string) => key },
    } })
    await flushPromises()
    const rail = wrapper.get('.cluster-workspace__rail').element
    const mountedView = wrapper.get('[data-testid="workspace-view"]').element
    loading.value = true
    await nextTick()
    expect(wrapper.find('[data-test="workspace-route-loading"]').exists()).toBe(true)
    expect(wrapper.get('.cluster-workspace__content').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('.cluster-workspace__route-view').attributes('style')).toContain('display: none')
    expect(wrapper.get('.cluster-workspace__rail').element).toBe(rail)
    expect(wrapper.get('[data-testid="workspace-view"]').element).toBe(mountedView)
    expect(wrapper.get('h1').text()).toBe('核心集群')
    loading.value = false
    await nextTick()
    expect(wrapper.find('[data-test="workspace-route-loading"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="workspace-view"]').element).toBe(mountedView)
    expect(mocks.getGroups).toHaveBeenCalledTimes(1)
  })

  it('restores the selected target from the URL and exposes one grouped capability rail', async () => {
    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('核心集群')
    expect(wrapper.get('h1').text()).toBe('核心集群')
    expect(wrapper.text()).toContain('clusterWorkspace.groups.topology')
    expect(wrapper.text()).toContain('clusterWorkspace.groups.operations')
    expect(wrapper.text()).toContain('clusterWorkspace.groups.automation')
    expect(wrapper.text()).toContain('clusterWorkspace.groups.governance')
    expect(wrapper.text()).toContain('clusterWorkspace.members')
    expect(wrapper.find('.cluster-workspace__rail').text()).not.toContain('clusterWorkspace.sections.actions.description')
    expect(mocks.getGroupInfo).toHaveBeenCalledWith(2)
    expect(wrapper.find('[data-testid="workspace-view"]').exists()).toBe(true)
  })

  it('does not repeat the overview description in the target context strip', async () => {
    currentRoute.name = 'clusterWorkspaceOverview'
    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })

    await flushPromises()

    expect(wrapper.find('.cluster-workspace__identity').text()).not.toContain('clusterWorkspace.sections.overview.description')
  })

  it('preserves deep-link query parameters while restoring the workspace target', async () => {
    currentRoute.query = {
      remediation_packages: 'openssl',
      target_group_ids: '7',
      target_tags: 'gpu',
    }
    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })

    await flushPromises()

    expect(mocks.replace).toHaveBeenCalledWith(expect.objectContaining({
      query: expect.objectContaining({
        group_id: '1',
        remediation_packages: 'openssl',
        target_group_ids: '7',
        target_tags: 'gpu',
      }),
    }))
    wrapper.unmount()
  })

  it('preserves only the selected group when navigating between capabilities', async () => {
    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })

    await flushPromises()
    const executionButton = wrapper.findAll('button').find((button) => button.text().includes('clusterWorkspace.sections.execution.label'))
    expect(executionButton).toBeDefined()
    await executionButton!.trigger('click')

    expect(mocks.push).toHaveBeenCalledWith({
      name: 'clusterExecution',
      query: { group_id: '2' },
    })

    await wrapper.find('#cluster-workspace-section').setValue('clusterMaintenance')
    expect(mocks.push).toHaveBeenLastCalledWith({
      name: 'clusterMaintenance',
      query: { group_id: '2' },
    })
  })

  it('shows a recoverable inline error when the visible group list cannot load', async () => {
    mocks.getGroups.mockRejectedValue(new Error('offline'))

    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })

    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('clusterWorkspace.groupLoadError')
    expect(wrapper.text()).toContain('clusterWorkspace.retry')
  })

  it('does not expose a capability when the actor lacks target-scope read access', async () => {
    mocks.hasPermission.mockImplementation((permission?: unknown): boolean => {
      if (typeof permission === 'function') return Boolean(permission())
      if (Array.isArray(permission) && permission.includes('cluster.group.read')) return false
      return true
    })

    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })
    await flushPromises()

    expect(wrapper.text()).not.toContain('clusterWorkspace.sections.execution.label')
    expect(wrapper.find('.cluster-workspace__rail').text()).toBe('')
  })

  it('loads every visible group page so a target beyond the first 100 can be restored', async () => {
    currentRoute.query = { group_id: '101' }
    mocks.getGroups.mockImplementation(async ({ page }: { page: number }) => ({
      data: {
        list: page === 1
          ? [{ group_id: 1, group_name: '第一页集群' }]
          : [{ group_id: 101, group_name: '跨页目标集群' }],
        currentPage: page,
        maxPage: 2,
      },
    }))

    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })
    await flushPromises()

    expect(mocks.getGroups).toHaveBeenNthCalledWith(1, { page: 1, pageSize: 100 })
    expect(mocks.getGroups).toHaveBeenNthCalledWith(2, { page: 2, pageSize: 100 })
    expect(wrapper.text()).toContain('跨页目标集群')
    expect(mocks.getGroupInfo).toHaveBeenCalledWith(101)
  })

  it('does not request a stale cross-account target before visible groups resolve', async () => {
    currentRoute.query = { group_id: '999' }
    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })

    await flushPromises()

    expect(mocks.getGroupInfo).not.toHaveBeenCalledWith(999)
    expect(mocks.getGroupInfo).toHaveBeenCalledWith(1)
    expect(mocks.replace).toHaveBeenCalledWith({
      name: 'clusterTask',
      query: { group_id: '1' },
    })
    expect(wrapper.text()).toContain('边缘集群')
  })

  it('waits for the group scope before requesting the selected group summary', async () => {
    const resolvedGroups = {
      data: {
        list: [{ group_id: 2, group_name: '核心集群' }],
        currentPage: 1,
        maxPage: 1,
      },
    }
    let resolveGroups: (() => void) | undefined
    mocks.getGroups.mockReturnValue(new Promise(resolve => {
      resolveGroups = () => resolve(resolvedGroups)
    }))

    mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })
    await Promise.resolve()
    expect(mocks.getGroupInfo).not.toHaveBeenCalled()

    resolveGroups?.()
    await flushPromises()
    expect(mocks.getGroupInfo).toHaveBeenCalledOnce()
    expect(mocks.getGroupInfo).toHaveBeenCalledWith(2)
  })

  it('shows summary failure as unavailable and retries it explicitly', async () => {
    mocks.getGroupInfo
      .mockRejectedValueOnce(new Error('summary unavailable'))
      .mockResolvedValueOnce({ data: { node_list: [] } })
    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })

    await flushPromises()
    expect(wrapper.text()).toContain('clusterWorkspace.unavailable')
    expect(wrapper.text()).not.toContain('clusterWorkspace.members')

    await wrapper.get('[data-testid="summary-retry"]').trigger('click')
    await flushPromises()
    expect(mocks.getGroupInfo).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).not.toContain('clusterWorkspace.ready')
    expect(wrapper.text()).toContain('clusterWorkspace.members')
  })

  it('clears target state when group_id is removed from the current route', async () => {
    const wrapper = mount(ClusterWorkspaceFrame, {
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })
    await flushPromises()
    expect(localStorage.getItem('tenon.cluster-workspace.group-id')).toBe('2')

    mocks.getGroupInfo.mockClear()
    currentRoute.query = {}
    await flushPromises()

    expect(wrapper.text()).toContain('clusterWorkspace.selectTarget')
    expect(localStorage.getItem('tenon.cluster-workspace.group-id')).toBeNull()
    expect(mocks.getGroupInfo).not.toHaveBeenCalled()
  })
})
