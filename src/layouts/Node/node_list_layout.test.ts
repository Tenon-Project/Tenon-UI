import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  getNodeListApi: vi.fn(),
  resetToken: vi.fn(),
  delNode: vi.fn(),
  getGroups: vi.fn(),
  confirmDialog: vi.fn(),
  showVerifyTwoFactorDialog: vi.fn(),
  routeQuery: {} as Record<string, string>,
  enable2FA: false,
  permissions: new Set<string>(['node.create', 'node.edit']),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.routeQuery }),
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    getNodeListApi: (...args: any[]) => mocks.getNodeListApi(...args),
    reset_token: (...args: any[]) => mocks.resetToken(...args),
    del_node: (...args: any[]) => mocks.delNode(...args),
  },
}))

vi.mock('@/shared/api/node_group', () => ({
  default: { getNodeGroupListApi: (...args: any[]) => mocks.getGroups(...args) },
}))

vi.mock('@/store/webSiteSetting', () => ({
  useWebsiteSettingStore: () => ({
    viewMode: { nodeList: 'SimpleView' },
    serverConfig: {},
  }),
}))

vi.mock('@/store/userInfo', () => ({
  useUserStore: () => ({
    enable2FA: mocks.enable2FA,
    check_user_permission: (perm: string) => mocks.permissions.has(perm),
  }),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: (perm: string) => mocks.permissions.has(perm),
}))

vi.mock('@/scripts/utils/dialogs', () => ({ default: { showVerifyTwoFactorDialog: (...args: any[]) => mocks.showVerifyTwoFactorDialog(...args) } }))
vi.mock('@/scripts/utils/confirmDialog', () => ({ default: (...args: any[]) => mocks.confirmDialog(...args) }))
vi.mock('@/components/nodeList/nodeList.vue', () => ({
  default: {
    props: ['nodeList', 'displayMode', 'loading', 'hasActiveFilters'],
    template: '<div data-testid="node-list"><button data-testid="delete-node" @click="$emit(\'action:del_node\', \'node-1\')">delete</button></div>',
  },
}))
vi.mock('@/components/dialogs/node/addNode.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/dialogs/node/editNode.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/dialogs/node/ResetTokenResult.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/dialogs/node/DeleteNodeDialog.vue', () => ({
  default: {
    name: 'DeleteNodeDialog',
    props: ['modelValue', 'targets'],
    template: '<div data-testid="delete-node-dialog-stub" :data-open="String(modelValue)" :data-targets="JSON.stringify(targets)" />',
  },
}))
vi.mock('@/components/nodeList/SwitchViewsButton.vue', () => ({ default: { template: '<button />' } }))
vi.mock('@/components/nodeList/NodeOperationalSummary.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/nodeList/NodeQuickDetailDrawer.vue', () => ({ default: { template: '<div />' } }))

import NodeListLayout from './node_list_layout.vue'

const stubs = {
  ToolsSelectBar: {
    props: ['modelValue', 'hideAddButton', 'barClass'],
    emits: ['update:modelValue', 'search:input', 'option:click', 'addButtonClick'],
    template: '<div data-testid="toolbar" :data-hide-add="String(Boolean(hideAddButton))"><slot name="append" /></div>',
  },
  nodeList: {
    props: ['nodeList', 'displayMode', 'loading', 'hasActiveFilters'],
    template: '<div data-testid="node-list">{{ nodeList.length }}<button data-testid="delete-node" @click="$emit(\'action:del_node\', \'node-1\')">delete</button></div>',
  },
  addNode: { template: '<div />' },
  EditNode: { template: '<div />' },
  ResetTokenResult: { template: '<div />' },
  SwitchViewsButton: { template: '<button />' },
  'v-pagination': { template: '<nav />' },
  'v-icon': { template: '<i />' },
}

describe('node_list_layout', () => {
  beforeEach(() => {
    localStorage.clear()
    mocks.getNodeListApi.mockReset()
    mocks.resetToken.mockReset()
    mocks.delNode.mockReset()
    mocks.getGroups.mockReset()
    mocks.getGroups.mockResolvedValue({ data: { list: [] } })
    mocks.confirmDialog.mockReset()
    mocks.showVerifyTwoFactorDialog.mockReset()
    mocks.routeQuery = {}
    mocks.enable2FA = false
    mocks.permissions = new Set(['node.create', 'node.edit'])
  })

  it('刷新当前页，卸载时取消未完成的刷新', async () => {
    vi.useFakeTimers()
    try {
      mocks.getNodeListApi.mockResolvedValueOnce({data:{currentPage:1,maxPage:1,list:[]}})
        .mockReturnValueOnce(new Promise(() => {}))
      const wrapper = mount(NodeListLayout, {global:{mocks:{$t:(key:string)=>key},stubs}})
      await vi.advanceTimersByTimeAsync(30_000)
      expect(mocks.getNodeListApi).toHaveBeenCalledTimes(2)
      const [query, signal] = mocks.getNodeListApi.mock.calls[1]
      expect(query).toEqual(mocks.getNodeListApi.mock.calls[0][0])
      expect(query.pageSize).toBe(24)
      wrapper.unmount()
      expect(signal.aborted).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('restores saved filters and page when returning to the node list', async () => {
    localStorage.setItem('tenon:node-list-state', JSON.stringify({
      params: { search: 'tag:prod', status: ['online'] },
      page: 3,
      savedAt: Date.now(),
    }))
    mocks.getNodeListApi.mockResolvedValue({
      data: {
        maxPage: 5,
        currentPage: 3,
        list: [],
      },
    })

    mount(NodeListLayout, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    await nextTick()
    await Promise.resolve()

    expect(mocks.getNodeListApi).toHaveBeenCalledWith(expect.objectContaining({
      search: 'tag:prod',
      status: ['online'],
      page: 3,
    }))
  })

  it('ignores stale saved filters so old local state does not hide nodes', async () => {
    localStorage.setItem('tenon:node-list-state', JSON.stringify({
      params: { search: 'tag:prod', status: ['online'] },
      page: 3,
      savedAt: Date.now() - 31 * 60 * 1000,
    }))
    mocks.getNodeListApi.mockResolvedValue({
      data: {
        maxPage: 1,
        currentPage: 1,
        list: [{ uuid: 'node-1' }],
      },
    })

    mount(NodeListLayout, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    await nextTick()
    await Promise.resolve()

    expect(mocks.getNodeListApi).toHaveBeenCalledWith(expect.objectContaining({
      search: '',
      page: 1,
    }))
    expect(mocks.getNodeListApi.mock.calls[0][0]).not.toHaveProperty('status')
    expect(localStorage.getItem('tenon:node-list-state')).toBeTruthy()
  })

  it('opens DeleteNodeDialog with target node when delete action is triggered', async () => {
    mocks.getNodeListApi.mockResolvedValue({
      data: {
        maxPage: 1,
        currentPage: 1,
        list: [{ uuid: 'node-1', name: 'Worker 1', baseData: { online: true } }],
      },
    })

    const wrapper = mount(NodeListLayout, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    await nextTick()
    await Promise.resolve()
    await wrapper.find('[data-testid="delete-node"]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('[data-testid="delete-node-dialog-stub"]')
    expect(dialog.attributes('data-open')).toBe('true')
    expect(JSON.parse(dialog.attributes('data-targets') || '[]')).toEqual([
      { uuid: 'node-1', name: 'Worker 1', online: true },
    ])
  })

  it('hides the add-node toolbar button when user lacks node.create permission', async () => {
    mocks.permissions = new Set(['node.edit'])
    mocks.getNodeListApi.mockResolvedValue({
      data: { maxPage: 1, currentPage: 1, list: [] },
    })

    const wrapper = mount(NodeListLayout, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })
    await nextTick()
    expect(wrapper.get('[data-testid="toolbar"]').attributes('data-hide-add')).toBe('true')
  })

  it('shows the add-node toolbar button when user has node.create permission', async () => {
    mocks.permissions = new Set(['node.create'])
    mocks.getNodeListApi.mockResolvedValue({
      data: { maxPage: 1, currentPage: 1, list: [] },
    })

    const wrapper = mount(NodeListLayout, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })
    await nextTick()
    expect(wrapper.get('[data-testid="toolbar"]').attributes('data-hide-add')).toBe('false')
  })
})
