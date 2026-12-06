import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { computed, nextTick, ref } from 'vue'
import {
  CLUSTER_WORKSPACE_CONTEXT,
  type ClusterWorkspaceContext,
  type ClusterWorkspaceGroupOption,
} from '@/modules/groups/workspace/context'

const mocks = vi.hoisted(() => ({
  listActions: vi.fn(),
  executeAction: vi.fn(),
  getResolvedNodes: vi.fn(),
  getProgressApi: vi.fn(),
  routerPush: vi.fn(),
}))

const route = vi.hoisted(() => ({ query: {} as Record<string, unknown> }))

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: mocks.routerPush }),
}))

vi.mock('vue-i18n', () => ({
  createI18n: () => ({ global: { locale: { value: 'zh-CN' }, t: (key: string) => key } }),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }),
}))

vi.mock('@/shared/api/cluster_actions', () => ({
  clusterActionsApi: {
    list: (...args: any[]) => mocks.listActions(...args),
    execute: (...args: any[]) => mocks.executeAction(...args),
  },
}))

vi.mock('@/shared/api/node_group', () => ({
  default: {
    getResolvedNodes: (...args: any[]) => mocks.getResolvedNodes(...args),
  },
}))

vi.mock('@/shared/api/cluster_run', () => ({
  getProgressApi: (...args: any[]) => mocks.getProgressApi(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

vi.mock('@/components/cluster/form/ClusterCommand.vue', () => ({
  default: { template: '<textarea />' },
}))

vi.mock('@/components/tables/auditPage/clusterTaskAudit.vue', () => ({
  default: { template: '<div />' },
}))

import ClusterActions from './ClusterActions.vue'

const stubs = {
  'v-alert': { template: '<div><slot /></div>' },
  'v-autocomplete': { template: '<div />' },
  'v-btn': { template: '<button><slot /></button>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-col': { template: '<div><slot /></div>' },
  'v-data-table': { template: '<div />' },
  'v-divider': { template: '<hr />' },
  'v-empty-state': { template: '<div />' },
  'v-icon': { template: '<span />' },
  'v-row': { template: '<div><slot /></div>' },
  'v-select': { template: '<div />' },
  'v-switch': { template: '<div />' },
  'v-text-field': { template: '<input />' },
}

function createWorkspace(
  selectedGroupId = 1,
  initialGroups: ClusterWorkspaceGroupOption[] = [{ id: 1, name: 'default' }],
): ClusterWorkspaceContext {
  const groups = ref(initialGroups)
  const selected = ref<number | null>(selectedGroupId)
  return {
    groups,
    selectedGroupId: selected,
    selectedGroup: computed(() => groups.value.find(group => group.id === selected.value) ?? null),
    selectedGroupSummary: ref({ memberCount: 0, onlineCount: 0, loading: false }),
    loadingGroups: ref(false),
    reloadGroups: vi.fn(async () => {}),
    navigate: vi.fn(async () => {}),
  }
}

function mountClusterActions(workspace = createWorkspace()) {
  return shallowMount(ClusterActions, {
    global: {
      mocks: { $t: (key: string) => key },
      provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspace },
      stubs,
    },
  })
}

async function flushMountedLoad() {
  await nextTick()
  await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

describe('ClusterActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    route.query = {}
    mocks.listActions.mockResolvedValue({
      data: [
        {
          action_id: 'node.shell',
          label: 'Shell',
          params: [],
          risk_level: 'low',
          provider_id: 'shell',
        },
      ],
    })
    mocks.getResolvedNodes.mockResolvedValue({
      data: {
        nodes: [{ uuid: 'node-1', name: 'node-1' }],
        total: 1,
      },
    })
    mocks.getProgressApi.mockResolvedValue({ data: { phase: 'running' } })
  })

  it('tracks the persistent execution and deep-links to the real execution view', async () => {
    route.query = { group_id: '999', task_uuid: 'execution-1' }
    const workspace = createWorkspace(7, [{ id: 7, name: 'workspace-target' }])

    const wrapper = mountClusterActions(workspace)
    await flushMountedLoad()

    expect(mocks.getProgressApi).toHaveBeenCalledWith('execution-1')
    expect(wrapper.find('cluster-task-audit-stub').exists()).toBe(false)
    expect((wrapper.vm as any).executionPhase).toBe('running')

    await (wrapper.vm as any).openExecution()
    expect(mocks.routerPush).toHaveBeenCalledWith({
      name: 'clusterExecution',
      query: { group_id: '7', uuid: 'execution-1' },
    })
  })

  it('shows the stable execution uuid returned by action submission', async () => {
    mocks.executeAction.mockResolvedValue({
      data: {
        task_uuid: 'execution-2',
        action_id: 'node.shell',
        status: 'queued',
        idempotency_key: 'request-2',
      },
    })

    const wrapper = mountClusterActions()
    await flushMountedLoad()
    ;(wrapper.vm as any).selectedNodeUuids = ['node-1']

    await (wrapper.vm as any).executeAction()

    expect(mocks.executeAction).toHaveBeenCalledWith('node.shell', expect.objectContaining({
      idempotency_key: expect.any(String),
    }), {
      asyncGuard: false,
      receipt: '',
    })
    expect(wrapper.text()).toContain('execution-2')
    expect((wrapper.vm as any).executionPhase).toBe('queued')
  })

  it('uses the shared workspace target and follows later target changes', async () => {
    route.query = { group_id: '999' }
    const workspace = createWorkspace(7, [
      { id: 1, name: 'default' },
      { id: 7, name: 'workspace-target' },
    ])

    const wrapper = mountClusterActions(workspace)
    await flushMountedLoad()

    expect((wrapper.vm as any).selectedGroup).toBe(7)
    expect(mocks.getResolvedNodes).toHaveBeenCalledWith(7)

    workspace.selectedGroupId.value = 1
    await flushMountedLoad()
    expect((wrapper.vm as any).selectedGroup).toBe(1)
    expect(mocks.getResolvedNodes).toHaveBeenLastCalledWith(1)
  })

  it('loads actions and resolved nodes while reading groups from the workspace context', async () => {
    const workspace = createWorkspace()
    const wrapper = mountClusterActions(workspace)

    await flushMountedLoad()

    expect((wrapper.vm as any).actions).toHaveLength(1)
    expect((wrapper.vm as any).selectedGroupName).toBe('default')
    expect((wrapper.vm as any).nodes).toEqual([{ uuid: 'node-1', name: 'node-1' }])
    expect(mocks.getResolvedNodes).toHaveBeenCalledWith(1)
  })

  it('does not accept legacy array payloads for resolved nodes', async () => {
    mocks.getResolvedNodes.mockResolvedValue({ data: [{ uuid: 'legacy-node' }] })

    const wrapper = mountClusterActions()

    await flushMountedLoad()

    expect((wrapper.vm as any).nodes).toEqual([])
    expect(mocks.getResolvedNodes).toHaveBeenCalledWith(1)
  })
})
