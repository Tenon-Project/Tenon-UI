import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { computed, nextTick, ref } from 'vue'
import { CLUSTER_WORKSPACE_CONTEXT, type ClusterWorkspaceContext } from '@/modules/groups/workspace/context'

const mocks = vi.hoisted(() => ({
  getTaskList: vi.fn(),
  routeQuery: {} as Record<string, unknown>,
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.routeQuery }),
}))

vi.mock('@/shared/api/cluster_file_send', () => ({
  default: {
    get_file_send_task_list: (...args: any[]) => mocks.getTaskList(...args),
  },
}))

vi.mock('@/components/nodeGroup/group_file_send/list.vue', () => ({
  default: {
    name: 'FileSendListStub',
    props: ['value'],
    template: '<div data-testid="task-count">{{ value.length }}</div>',
  },
}))

vi.mock('@/components/dialogs/nodeGroup/file_send/create_task.vue', () => ({
  default: { name: 'CreateFileSendTaskStub', template: '<div />' },
}))

vi.mock('@/components/nodeGroup/group_file_send/info.vue', () => ({
  default: { name: 'FileSendInfoStub', template: '<div />' },
}))

import NodeGroupFileSendLayout from './node_group_file_send_layout.vue'

function workspaceContext(): ClusterWorkspaceContext {
  const groups = ref([{ id: 7, name: 'Production' }])
  const selectedGroupId = ref<number | null>(7)
  return {
    groups,
    selectedGroupId,
    selectedGroup: computed(() => groups.value[0] ?? null),
    selectedGroupSummary: ref({ memberCount: 0, onlineCount: 0, loading: false }),
    loadingGroups: ref(false),
    reloadGroups: vi.fn(),
    navigate: vi.fn(),
  }
}

const stubs = {
  'v-col': { template: '<div><slot /></div>' },
  'v-pagination': { template: '<div />' },
  'v-row': { template: '<div><slot /></div>' },
}

async function flushMountedLoad() {
  await nextTick()
  await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

describe('node_group_file_send_layout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.routeQuery = {}
    mocks.getTaskList.mockResolvedValue({
      data: {
        list: [{ uuid: 'task-1' }],
        maxPage: 2,
        currentPage: 1,
      },
    })
  })

  it('loads file distribution tasks from the unified paginated payload', async () => {
    const wrapper = shallowMount(NodeGroupFileSendLayout, {
      global: {
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspaceContext() },
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    await flushMountedLoad()

    expect((wrapper.vm as any).task_list).toEqual([{ uuid: 'task-1' }])
    expect((wrapper.vm as any).maxPage).toBe(2)
    expect((wrapper.vm as any).currentPage).toBe(1)
  })

  it('does not accept legacy array payloads for the paginated task list', async () => {
    mocks.getTaskList.mockResolvedValue({ data: [{ uuid: 'legacy-task' }] })

    const wrapper = shallowMount(NodeGroupFileSendLayout, {
      global: {
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspaceContext() },
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    await flushMountedLoad()

    expect((wrapper.vm as any).task_list).toEqual([])
  })

  it('refreshes the list after creating a task without opening its detail dialog', async () => {
    const wrapper = shallowMount(NodeGroupFileSendLayout, {
      global: {
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspaceContext() },
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    await flushMountedLoad()
    ;(wrapper.vm as any).onTaskCreated('task-v2-1')
    await flushMountedLoad()

    expect((wrapper.vm as any).task_info).toEqual({ flag: false, uuid: null })
    expect(mocks.getTaskList).toHaveBeenCalledTimes(2)
  })
})
