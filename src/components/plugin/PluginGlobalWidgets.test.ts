import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import pinia from '@/plugins/pinia'
import { useUserStore } from '@/store/userInfo'

const mocks = vi.hoisted(() => ({
  listPluginFrontendComponents: vi.fn(),
  loadPluginVueComponent: vi.fn(),
  route: {
    name: 'dashboard' as string | null,
    path: '/',
    fullPath: '/',
    meta: {} as Record<string, unknown>,
  },
}))

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
}))

vi.mock('@/shared/api/plugins', () => ({
  getPluginComponentsApi: vi.fn(),
}))

vi.mock('@/scripts/plugins/runtimeLoader', () => ({
  loadPluginVueComponent: (...args: any[]) => mocks.loadPluginVueComponent(...args),
  listPluginFrontendComponents: (...args: any[]) => mocks.listPluginFrontendComponents(...args),
  listPluginMenuComponents: vi.fn(),
  invalidatePluginComponentsCatalog: vi.fn(),
}))

vi.mock('@/scripts/plugins/pluginHttpClient', () => ({
  createPluginHttpClient: () => ({ request: vi.fn() }),
}))

vi.mock('vue3-eventbus', () => ({
  default: {
    on: vi.fn(),
    off: vi.fn(),
  },
}))

import PluginGlobalWidgets from './PluginGlobalWidgets.vue'

enableAutoUnmount(afterEach)

const ACCESS_TOKEN = 'header.payload.signature'
const REMEMBERED_ACCESS_TOKEN = 'remembered.payload.signature'

function setCurrentUserPermissions(permissions: string[]) {
  useUserStore(pinia).$patch({
    id: permissions.length ? 1 : null,
    userName: permissions.length ? 'admin' : null,
    permissions,
  })
}

/**
 * global 挂件本体（框架）在首屏挂载后立即拉取清单并加载，无需等待交互。
 */
async function waitForInitialLoad() {
  await flushPromises()
}

describe('PluginGlobalWidgets', () => {
  beforeEach(() => {
    mocks.listPluginFrontendComponents.mockReset()
    mocks.loadPluginVueComponent.mockReset()
    mocks.route.name = 'dashboard'
    mocks.route.path = '/'
    mocks.route.fullPath = '/'
    mocks.route.meta = {}
    sessionStorage.clear()
    localStorage.clear()
    useUserStore(pinia).$reset()
    sessionStorage.setItem('accessToken', ACCESS_TOKEN)
    setCurrentUserPermissions(['plugin.example-agent.use'])
  })

  it('loads permitted global plugin components on mount', async () => {
    mocks.listPluginFrontendComponents.mockResolvedValue([{
      plugin_id: 'example-agent',
      component_name: 'AgentChatDock',
      component_type: 'global',
      entry_file: 'AgentChatDock.vue',
      required_permission: 'plugin.example-agent.use',
    }])
    mocks.loadPluginVueComponent.mockResolvedValue(defineComponent({
      setup() {
        return () => h('aside', { class: 'agent-chat-dock' }, 'AI')
      },
    }))

    const wrapper = mount(PluginGlobalWidgets)
    await waitForInitialLoad()

    // 挂件框架首屏立即加载（重内容由挂件自身在点击时加载）
    expect(mocks.listPluginFrontendComponents).toHaveBeenCalledWith('global')
    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith(
      'example-agent',
      'AgentChatDock.vue',
      expect.objectContaining({ component_name: 'AgentChatDock' }),
    )
    expect(wrapper.find('.agent-chat-dock').exists()).toBe(true)
  })

  it('does not load global components without required permission', async () => {
    mocks.listPluginFrontendComponents.mockResolvedValue([{
      plugin_id: 'example-agent',
      component_name: 'AgentChatDock',
      component_type: 'global',
      entry_file: 'AgentChatDock.vue',
      required_permission: 'plugin.example-agent.use',
    }])
    setCurrentUserPermissions(['node.view'])

    mount(PluginGlobalWidgets)
    await waitForInitialLoad()

    expect(mocks.loadPluginVueComponent).not.toHaveBeenCalled()
  })

  it('uses plugin-defined visibility rules for hidden routes', async () => {
    mocks.route.name = 'error'
    mocks.route.path = '/error/404'
    mocks.route.fullPath = '/error/404'
    mocks.route.meta = { pass_login: true }
    mocks.listPluginFrontendComponents.mockResolvedValue([{
      plugin_id: 'example-agent',
      component_name: 'AgentChatDock',
      component_type: 'global',
      entry_file: 'AgentChatDock.vue',
      required_permission: 'plugin.example-agent.use',
      props: {
        visibility: {
          hideMetaKeys: ['pass_login'],
          hidePathPrefixes: ['/error'],
        },
      },
    }])

    mount(PluginGlobalWidgets)
    await waitForInitialLoad()

    expect(mocks.listPluginFrontendComponents).toHaveBeenCalledWith('global')
    expect(mocks.loadPluginVueComponent).not.toHaveBeenCalled()
  })

  it('does not request global plugin components before authentication', async () => {
    sessionStorage.removeItem('accessToken')
    setCurrentUserPermissions(['plugin.example-agent.use'])

    mount(PluginGlobalWidgets)
    await waitForInitialLoad()

    expect(mocks.listPluginFrontendComponents).not.toHaveBeenCalled()
  })

  it('loads global plugin components with remembered auth tokens', async () => {
    sessionStorage.removeItem('accessToken')
    localStorage.setItem('authStorageMode', 'persistent')
    localStorage.setItem('accessToken', REMEMBERED_ACCESS_TOKEN)
    setCurrentUserPermissions(['plugin.example-agent.use'])
    mocks.listPluginFrontendComponents.mockResolvedValue([])

    mount(PluginGlobalWidgets)
    await waitForInitialLoad()

    expect(mocks.listPluginFrontendComponents).toHaveBeenCalledWith('global')
  })

  it('reloads global plugin components after user permissions initialize', async () => {
    setCurrentUserPermissions([])
    mocks.listPluginFrontendComponents.mockResolvedValue([{
      plugin_id: 'example-agent',
      component_name: 'AgentChatDock',
      component_type: 'global',
      entry_file: 'AgentChatDock.vue',
      required_permission: 'plugin.example-agent.use',
    }])
    mocks.loadPluginVueComponent.mockResolvedValue(defineComponent({
      setup() {
        return () => h('aside', { class: 'agent-chat-dock' }, 'AI')
      },
    }))

    const wrapper = mount(PluginGlobalWidgets)
    await waitForInitialLoad()

    expect(mocks.listPluginFrontendComponents).toHaveBeenCalledTimes(1)
    expect(mocks.loadPluginVueComponent).not.toHaveBeenCalled()

    setCurrentUserPermissions(['plugin.example-agent.use'])
    await nextTick()
    await flushPromises()

    expect(mocks.listPluginFrontendComponents).toHaveBeenCalledTimes(2)
    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith(
      'example-agent',
      'AgentChatDock.vue',
      expect.objectContaining({ component_name: 'AgentChatDock' }),
    )
    expect(wrapper.find('.agent-chat-dock').exists()).toBe(true)
  })
})
