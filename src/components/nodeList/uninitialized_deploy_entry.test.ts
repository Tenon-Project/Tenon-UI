import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(),
  permissions: new Set<string>(['node.edit']),
  getNodeInfo: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: (...args: unknown[]) => mocks.routerPush(...args) }),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

vi.mock('@/shared/session/user', () => ({
  hasPermission: (perm: string) => mocks.permissions.has(perm),
}))

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    get_node_info: (...args: unknown[]) => mocks.getNodeInfo(...args),
  },
}))

vi.mock('vue-clipboard3', () => ({
  default: () => ({ toClipboard: vi.fn() }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showError: vi.fn(), showSuccess: vi.fn() },
}))

import SimpleView from '@/components/nodeList/viewMode/simpleView.vue'
import AdvancedView from '@/components/nodeList/viewMode/advancedView.vue'
import NodeQuickDetailDrawer from '@/components/nodeList/NodeQuickDetailDrawer.vue'

const uninitializedNode = {
  uuid: 'node-uninit-1',
  name: 'edge-01',
  tags: [],
  baseData: {
    online: false,
    platform: '未知',
    hostname: '未知',
  },
}

const onlineNode = {
  uuid: 'node-online-1',
  name: 'edge-02',
  tags: [],
  baseData: {
    online: true,
    platform: 'Linux',
    hostname: 'edge-02',
  },
}

const commonStubs = {
  NodeBaseInfo: { template: '<div />' },
  AgentUpgradeConfirmDialog: { template: '<div />' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-table': { template: '<table><slot /></table>' },
  'v-checkbox': { template: '<input type="checkbox" />' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-icon': { template: '<i />' },
  'v-progress-linear': { template: '<div />' },
  'v-navigation-drawer': { template: '<div><slot /></div>' },
  'v-btn': {
    props: ['disabled', 'title'],
    template: '<button :data-testid="$attrs[\'data-testid\']" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
}

describe('uninitialized node deploy client entrypoints', () => {
  beforeEach(() => {
    mocks.routerPush.mockReset()
    mocks.getNodeInfo.mockReset()
    mocks.getNodeInfo.mockResolvedValue({ data: {} })
    mocks.permissions = new Set(['node.edit'])
  })

  it('shows deployClient button on uninitialized cards in simpleView and routes to install panel', async () => {
    const wrapper = mount(SimpleView, {
      props: { nodeList: [uninitializedNode, onlineNode] },
      global: {
        mocks: {
          $t: (key: string) => key,
          $router: { push: mocks.routerPush },
        },
        stubs: commonStubs,
      },
    })

    const deployBtns = wrapper.findAll('[data-testid="node-card-deploy-client"]')
    expect(deployBtns).toHaveLength(1)
    await deployBtns[0].trigger('click')
    expect(mocks.routerPush).toHaveBeenCalledWith({
      name: 'nodeControl',
      hash: '#node-uninit-1',
      query: { panel: 'install' },
    })
  })

  it('hides deployClient button in simpleView when user lacks node.edit permission', () => {
    mocks.permissions = new Set()
    const wrapper = mount(SimpleView, {
      props: { nodeList: [uninitializedNode] },
      global: {
        mocks: {
          $t: (key: string) => key,
          $router: { push: mocks.routerPush },
        },
        stubs: commonStubs,
      },
    })

    expect(wrapper.find('[data-testid="node-card-deploy-client"]').exists()).toBe(false)
  })

  it('shows deployClient row action on uninitialized rows in advancedView and routes to install panel', async () => {
    const wrapper = mount(AdvancedView, {
      props: { nodeList: [uninitializedNode, onlineNode] },
      global: {
        mocks: {
          $t: (key: string) => key,
          $router: { push: mocks.routerPush },
        },
        stubs: commonStubs,
      },
    })

    const deployBtns = wrapper.findAll('[data-testid="node-table-deploy-client"]')
    expect(deployBtns).toHaveLength(1)
    await deployBtns[0].trigger('click')
    expect(mocks.routerPush).toHaveBeenCalledWith({
      name: 'nodeControl',
      hash: '#node-uninit-1',
      query: { panel: 'install' },
    })
  })

  it('shows deployClient primary CTA in NodeQuickDetailDrawer for uninitialized nodes', async () => {
    const wrapper = mount(NodeQuickDetailDrawer, {
      props: { open: true, node: uninitializedNode },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: commonStubs,
      },
    })

    const deployBtn = wrapper.find('[data-testid="drawer-deploy-client"]')
    expect(deployBtn.exists()).toBe(true)
    await deployBtn.trigger('click')
    expect(mocks.routerPush).toHaveBeenCalledWith({
      name: 'nodeControl',
      hash: '#node-uninit-1',
      query: { panel: 'install' },
    })
  })
})
