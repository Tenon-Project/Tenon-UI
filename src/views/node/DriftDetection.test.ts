import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { computed, nextTick, ref } from 'vue'
import {
  CLUSTER_WORKSPACE_CONTEXT,
  type ClusterWorkspaceContext,
  type ClusterWorkspaceGroupOption,
} from '@/modules/groups/workspace/context'

const mocks = vi.hoisted(() => ({
  getProfiles: vi.fn(),
  getOrphanedProfiles: vi.fn(),
  getRuns: vi.fn(),
  getBaseNodeList: vi.fn(),
  hasPermission: vi.fn(),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
  // CodeEditor 间接引入的 http 模块会创建 i18n 实例，这里补上最小实现。
  createI18n: () => ({ global: { t: (key: string) => key, locale: { value: 'zh-CN' } } }),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: (...args: any[]) => mocks.hasPermission(...args),
}))

vi.mock('@/shared/api/drift', () => ({
  driftApi: {
    getProfiles: (...args: any[]) => mocks.getProfiles(...args),
    getOrphanedProfiles: (...args: any[]) => mocks.getOrphanedProfiles(...args),
    getRuns: (...args: any[]) => mocks.getRuns(...args),
    createProfile: vi.fn(),
    updateProfile: vi.fn(),
    deleteProfile: vi.fn(),
    getProfile: vi.fn(),
    createProbe: vi.fn(),
    updateProbe: vi.fn(),
    deleteProbe: vi.fn(),
    requestBaseline: vi.fn(),
    runProfile: vi.fn(),
    getRun: vi.fn(),
  },
}))

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    get_base_node_list: (...args: any[]) => mocks.getBaseNodeList(...args),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

import DriftDetection from './DriftDetection.vue'

const stubs = {
  'v-alert': { template: '<div><slot /></div>' },
  'v-autocomplete': { template: '<div />' },
  'v-btn': { template: '<button><slot /></button>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-title': { template: '<div><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-col': { template: '<div><slot /></div>' },
  'v-data-table': { template: '<div />' },
  'v-dialog': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<span />' },
  'v-row': { template: '<div><slot /></div>' },
  'v-select': { template: '<div />' },
  'v-tab': { template: '<div />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-tabs': { template: '<div><slot /></div>' },
  'v-text-field': { template: '<input />' },
  'v-textarea': { template: '<textarea />' },
  'v-window': { template: '<div><slot /></div>' },
  'v-window-item': { template: '<div><slot /></div>' },
}

async function flushMountedLoad() {
  await nextTick()
  await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

function createWorkspace(
  groups: ClusterWorkspaceGroupOption[] = [{ id: 1, name: 'default' }],
  selectedGroup = 1,
): ClusterWorkspaceContext {
  const groupCatalog = ref(groups)
  const selectedGroupId = ref<number | null>(selectedGroup)
  return {
    groups: groupCatalog,
    selectedGroupId,
    selectedGroup: computed(() => (
      groupCatalog.value.find(group => group.id === selectedGroupId.value) ?? null
    )),
    selectedGroupSummary: ref({ memberCount: 0, onlineCount: 0, loading: false }),
    loadingGroups: ref(false),
    reloadGroups: vi.fn(async () => undefined),
    navigate: vi.fn(async () => undefined),
  }
}

function mountDrift(workspace = createWorkspace()) {
  return shallowMount(DriftDetection, {
    global: {
      mocks: { $t: (key: string) => key },
      provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspace },
      stubs,
    },
  })
}

describe('DriftDetection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.hasPermission.mockReturnValue(true)
    mocks.getBaseNodeList.mockResolvedValue({ data: { list: [{ uuid: 'node-1', name: 'node' }] } })
    mocks.getProfiles.mockResolvedValue({ data: { list: [{ uuid: 'profile-1', name: 'profile' }] } })
    mocks.getOrphanedProfiles.mockResolvedValue({ data: { list: [{ uuid: 'orphan-1', name: 'orphan' }] } })
    mocks.getRuns.mockResolvedValue({ data: { list: [{ uuid: 'run-1', status: 'completed' }] } })
  })

  it('loads profiles for and follows the shared workspace target', async () => {
    const workspace = createWorkspace([
      { id: 1, name: 'default' },
      { id: 7, name: 'workspace-target' },
    ], 7)
    const wrapper = mountDrift(workspace)
    await flushMountedLoad()

    expect((wrapper.vm as any).selectedGroup).toBe(7)
    expect(mocks.getProfiles).toHaveBeenCalledWith({ group_id: 7, pageSize: 100 })

    workspace.selectedGroupId.value = 1
    await flushMountedLoad()
    expect((wrapper.vm as any).selectedGroup).toBe(1)
    expect(mocks.getProfiles).toHaveBeenLastCalledWith({ group_id: 1, pageSize: 100 })

    ;(wrapper.vm as any).selectedGroup = 7
    expect(workspace.selectedGroupId.value).toBe(7)
  })

  it('loads business lists while consuming groups from the shared workspace catalog', async () => {
    const wrapper = mountDrift()

    await flushMountedLoad()

    expect((wrapper.vm as any).groupOptions).toEqual([{ title: 'default', value: 1 }])
    expect((wrapper.vm as any).nodes).toEqual([{ uuid: 'node-1', name: 'node' }])
    expect((wrapper.vm as any).profiles).toEqual([{ uuid: 'profile-1', name: 'profile' }])
    expect((wrapper.vm as any).orphanedProfiles).toEqual([{ uuid: 'orphan-1', name: 'orphan' }])
    expect((wrapper.vm as any).runs).toEqual([{ uuid: 'run-1', status: 'completed' }])
    expect(mocks.getOrphanedProfiles).toHaveBeenCalledWith({ pageSize: 100 })
  })

  it('does not let an older target response overwrite the current workspace target', async () => {
    let resolveOldRequest: ((value: unknown) => void) | undefined
    const oldRequest = new Promise(resolve => {
      resolveOldRequest = resolve
    })
    mocks.getProfiles.mockImplementation((params: { group_id?: number }) => (
      params.group_id === 7
        ? oldRequest
        : Promise.resolve({ data: { list: [{ uuid: 'current-profile', name: 'current' }] } })
    ))
    const workspace = createWorkspace([
      { id: 1, name: 'current-target' },
      { id: 7, name: 'old-target' },
    ], 7)
    const wrapper = mountDrift(workspace)
    await nextTick()

    workspace.selectedGroupId.value = 1
    await flushMountedLoad()
    expect((wrapper.vm as any).profiles).toEqual([{ uuid: 'current-profile', name: 'current' }])

    resolveOldRequest?.({ data: { list: [{ uuid: 'stale-profile', name: 'stale' }] } })
    await flushMountedLoad()
    expect((wrapper.vm as any).profiles).toEqual([{ uuid: 'current-profile', name: 'current' }])
  })

  it('does not accept legacy array or items payloads for paginated lists', async () => {
    mocks.getBaseNodeList.mockResolvedValue({ data: [{ uuid: 'legacy-node' }] })
    mocks.getProfiles.mockResolvedValue({ data: { items: [{ uuid: 'legacy-profile' }] } })
    mocks.getOrphanedProfiles.mockResolvedValue({ data: [{ uuid: 'legacy-orphan' }] })
    mocks.getRuns.mockResolvedValue({ data: [{ uuid: 'legacy-run' }] })

    const wrapper = mountDrift(createWorkspace([]))

    await flushMountedLoad()

    expect((wrapper.vm as any).groupOptions).toEqual([])
    expect((wrapper.vm as any).nodes).toEqual([])
    expect((wrapper.vm as any).profiles).toEqual([])
    expect((wrapper.vm as any).orphanedProfiles).toEqual([])
    expect((wrapper.vm as any).runs).toEqual([])
  })

  it('formats drift run and node status timestamps', async () => {
    const rawTime = '2026-07-14T00:00:00Z'
    mocks.getRuns.mockResolvedValue({ data: { list: [{ uuid: 'run-1', status: 'completed', started_at: rawTime }] } })
    const wrapper = mountDrift()
    await flushMountedLoad()
    const vm = wrapper.vm as any
    vm.runDetail = {
      uuid: 'run-1',
      status: 'completed',
      node_statuses: [{ node_uuid: 'node-1', node_name: 'node', status: 'ok', received_at: rawTime }],
    }
    await nextTick()
    expect(wrapper.text()).not.toContain(rawTime)
  })

  it('uses backend drift write permission key for write actions', async () => {
    shallowMount(DriftDetection, {
      global: {
        mocks: { $t: (key: string) => key },
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: createWorkspace() },
        stubs,
      },
    })

    await flushMountedLoad()

    expect(mocks.hasPermission).toHaveBeenCalledWith('drift.write')
  })
})
