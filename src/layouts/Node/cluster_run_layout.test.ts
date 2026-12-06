import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, nextTick, ref } from 'vue'
import { CLUSTER_WORKSPACE_CONTEXT, type ClusterWorkspaceContext } from '@/modules/groups/workspace/context'

const mocks = vi.hoisted(() => ({
  getListApi: vi.fn(),
  getCommandInfoApi: vi.fn(),
  push: vi.fn(),
}))
const route = vi.hoisted(() => ({ query: {} as Record<string, unknown> }))

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: mocks.push }),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

vi.mock('@/shared/api/cluster_run', () => ({
  getListApi: (...args: any[]) => mocks.getListApi(...args),
  createApi: vi.fn(),
  deleteApi: vi.fn(),
  getCommandInfoApi: (...args: any[]) => mocks.getCommandInfoApi(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: vi.fn(),
    showApiSuccess: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/confirmDialog', () => ({
  default: vi.fn(),
}))

vi.mock('@/scripts/utils/localConfigUtils', () => ({
  default: {
    load_userinfo: () => ({}),
    load_web_config: () => ({ serverConfig: {} }),
  },
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: {
    showVerifyTwoFactorDialog: vi.fn(),
  },
}))

import ClusterRunLayout from './cluster_run_layout.vue'

function workspaceContext(groupId = 7): ClusterWorkspaceContext {
  const groups = ref([{ id: 7, name: 'Production' }, { id: 8, name: 'Canary' }])
  const selectedGroupId = ref<number | null>(groupId)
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

describe('cluster_run_layout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    route.query = {}
  })

  it('prefills command execution from the workspace target and preserves it in result links', async () => {
    route.query = { group_id: '7' }
    const workspace = workspaceContext(7)
    mocks.getListApi.mockResolvedValue({ data: { list: [], maxPage: 1 } })
    mocks.getCommandInfoApi.mockResolvedValue({ data: { group: '7', basePath: '/', shell: 'true' } })
    const wrapper = mount(ClusterRunLayout, {
      global: {
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspace },
        stubs: {
          'v-icon': { template: '<i />' },
          create_shell_task: {
            props: ['group'],
            template: '<div data-testid="runner-group">{{ group }}</div>',
          },
          result_show: { template: '<div />' },
          result_list: { template: '<div />' },
        },
      },
    })
    await nextTick()
    expect(wrapper.find('section.sm-page .sm-page__header .sm-page__icon').exists()).toBe(true)
    expect(wrapper.get('[data-testid="runner-group"]').text()).toBe('7')

    ;(wrapper.vm as any).selectResult('run-1')
    await nextTick()
    expect(mocks.push).toHaveBeenCalledWith({ query: { group_id: '7', uuid: 'run-1' } })
  })

  it('tracks target changes from the shared workspace without reloading the page', async () => {
    mocks.getListApi.mockResolvedValue({ data: { list: [], maxPage: 1 } })
    const workspace = workspaceContext(7)
    const wrapper = mount(ClusterRunLayout, {
      global: {
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspace },
        stubs: {
          'v-icon': { template: '<i />' },
          create_shell_task: {
            props: ['group'],
            template: '<div data-testid="runner-group">{{ group }}</div>',
          },
          result_show: { template: '<div />' },
          result_list: { template: '<div />' },
        },
      },
    })
    await nextTick()
    workspace.selectedGroupId.value = 8
    await nextTick()
    expect(wrapper.get('[data-testid="runner-group"]').text()).toBe('8')
  })

  it('stores maxPage from list response for pagination', async () => {
    mocks.getListApi.mockResolvedValue({
      data: {
        list: [{ uuid: 'run-1' }],
        maxPage: 3,
      },
    })

    const wrapper = mount(ClusterRunLayout, {
      global: {
        provide: { [CLUSTER_WORKSPACE_CONTEXT as symbol]: workspaceContext() },
        stubs: {
          'v-icon': { template: '<i />' },
          create_shell_task: { template: '<div />' },
          result_show: { template: '<div />' },
          result_list: {
            props: ['maxPage', 'data'],
            template: '<div data-testid="result-list">{{ maxPage }}|{{ data.length }}</div>',
          },
        },
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.get('[data-testid="result-list"]').text()).toBe('3|1')
  })
})
