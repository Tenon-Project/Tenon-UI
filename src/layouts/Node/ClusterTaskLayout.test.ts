import { flushPromises, shallowMount } from '@vue/test-utils'
import { computed, nextTick, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CLUSTER_WORKSPACE_CONTEXT,
  type ClusterWorkspaceContext,
} from '@/modules/groups/workspace/context'

const mocks = vi.hoisted(() => ({
  getList: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/shared/api/clusterTask', () => ({
  deleteByUuidApi: vi.fn(),
  enableDisableApi: vi.fn(),
  getByUUIDApi: vi.fn(),
  getDetailApi: vi.fn(),
  getListApi: (...args: unknown[]) => mocks.getList(...args),
  saveClusterTaskApi: vi.fn(),
  verifyCommandApi: vi.fn(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showApiSuccess: vi.fn() },
}))

vi.mock('@/scripts/utils/confirmDialog', () => ({ default: vi.fn() }))

import ClusterTaskLayout from './ClusterTaskLayout.vue'

function workspaceContext(): ClusterWorkspaceContext {
  const groups = ref([
    { id: 7, name: 'Production' },
    { id: 8, name: 'Canary' },
  ])
  const selectedGroupId = ref<number | null>(7)
  return {
    groups,
    selectedGroupId,
    selectedGroup: computed(() => groups.value.find(group => group.id === selectedGroupId.value) ?? null),
    selectedGroupSummary: ref({ memberCount: 0, onlineCount: 0, loading: false }),
    loadingGroups: ref(false),
    reloadGroups: vi.fn(),
    navigate: vi.fn(),
  }
}

describe('ClusterTaskLayout workspace target', () => {
  beforeEach(() => {
    mocks.getList.mockReset()
    mocks.getList.mockResolvedValue({ data: { list: [], maxPage: 1 } })
  })

  it('filters tasks and dialog options through the shared workspace groups', async () => {
    const workspace = workspaceContext()
    const wrapper = shallowMount(ClusterTaskLayout, {
      global: {
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspace },
      },
    })
    await flushPromises()

    expect(mocks.getList).toHaveBeenCalledWith(expect.objectContaining({ node_group: 7 }))
    expect((wrapper.vm as any).groupList).toEqual([
      { group_id: 7, group_name: 'Production' },
      { group_id: 8, group_name: 'Canary' },
    ])

    mocks.getList.mockClear()
    workspace.selectedGroupId.value = 8
    await nextTick()
    await flushPromises()

    expect(mocks.getList).toHaveBeenCalledWith(expect.objectContaining({ node_group: 8 }))
  })
})
