import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, inject } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getPluginFrontendApi: vi.fn(),
  loadPluginVueComponent: vi.fn(),
  pluginHttpClient: { request: vi.fn() },
  route: {
    name: 'pluginPage',
    params: { pluginId: 'example-agent' },
    path: '/plugins/example-agent/page',
    meta: {} as Record<string, any>,
  },
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: () => true,
  useSessionUserStore: () => ({ init: true, id: 1, permissions: [], userName: 'fixture', getUserInfo: vi.fn() }),
}))

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({}),
  // PluginPage 经 @/app/router 引入真实路由模块，其模块加载会执行 createAppRouter()
  createRouter: () => ({
    beforeEach: () => undefined,
    currentRoute: { value: { fullPath: '', name: null, meta: {}, params: {}, query: {} } },
  }),
  createWebHistory: () => ({}),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
  // PluginPage 经 @/app/router 引入真实 @/i18n 模块，其模块加载会调用 createI18n
  createI18n: () => ({
    global: {
      locale: { value: 'zh-CN' },
      t: (key: string) => key,
      mergeLocaleMessage: () => undefined,
    },
  }),
}))

vi.mock('@/shared/api/plugins', () => ({
  getPluginFrontendApi: (...args: any[]) => mocks.getPluginFrontendApi(...args),
}))

vi.mock('@/scripts/plugins/runtimeLoader', () => ({
  loadPluginVueComponent: (...args: any[]) => mocks.loadPluginVueComponent(...args),
}))

vi.mock('@/scripts/plugins/pluginHttpClient', () => ({
  createPluginHttpClient: () => mocks.pluginHttpClient,
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

import PluginPage from './PluginPage.vue'

describe('PluginPage dynamic component host context', () => {
  beforeEach(() => {
    mocks.getPluginFrontendApi.mockReset()
    mocks.loadPluginVueComponent.mockReset()
    mocks.pluginHttpClient.request.mockReset()
    mocks.route.name = 'pluginPage'
    mocks.route.params = { pluginId: 'example-agent' }
    mocks.route.path = '/plugins/example-agent/page'
    mocks.route.meta = {}
  })

  it('provides httpClient to loaded plugin page components', async () => {
    let injectedHttpClient: unknown = null
    mocks.getPluginFrontendApi.mockResolvedValue({
      data: [{
        plugin_id: 'example-agent',
        component_type: 'page',
        component_name: 'AIChatPage',
        entry_file: 'AIChatPage.vue',
        route_path: '/plugins/example-agent/page',
      }],
    })
    mocks.loadPluginVueComponent.mockResolvedValue(defineComponent({
      setup() {
        injectedHttpClient = inject('httpClient')
        return () => h('div', { class: 'dynamic-plugin-page' }, 'dynamic page')
      },
    }))

    const wrapper = mount(PluginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'v-icon': { template: '<span><slot /></span>' },
          'v-progress-circular': { template: '<span />' },
        },
      },
    })

    await flushPromises()

    expect(mocks.getPluginFrontendApi).toHaveBeenCalledWith('example-agent')
    expect(injectedHttpClient).toBe(mocks.pluginHttpClient)
    expect(wrapper.find('.dynamic-plugin-page').exists()).toBe(true)
  })

  it('loads only the most specific matching plugin page component', async () => {
    mocks.getPluginFrontendApi.mockResolvedValue({
      data: [
        {
          plugin_id: 'example-agent',
          component_type: 'page',
          component_name: 'CatchAllPage',
          entry_file: 'CatchAllPage.vue',
          route_path: '/plugins/example-agent/:pageName(.*)*',
        },
        {
          plugin_id: 'example-agent',
          component_type: 'page',
          component_name: 'CurrentPage',
          entry_file: 'CurrentPage.vue',
          route_path: '/plugins/example-agent/page',
        },
      ],
    })
    mocks.loadPluginVueComponent.mockResolvedValue(defineComponent({
      setup() {
        return () => h('div', { class: 'selected-plugin-page' }, 'selected page')
      },
    }))

    const wrapper = mount(PluginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'v-icon': { template: '<span><slot /></span>' },
          'v-progress-circular': { template: '<span />' },
        },
      },
    })

    await flushPromises()

    expect(mocks.loadPluginVueComponent).toHaveBeenCalledTimes(1)
    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith(
      'example-agent',
      'CurrentPage.vue',
      expect.objectContaining({ component_name: 'CurrentPage' }),
    )
    expect(wrapper.find('.selected-plugin-page').exists()).toBe(true)
  })

  it('passes dynamic route parameters to the loaded plugin page', async () => {
    mocks.route.path = '/plugins/example-agent/runs/run-123'
    mocks.getPluginFrontendApi.mockResolvedValue({
      data: [{
        plugin_id: 'example-agent',
        component_type: 'page',
        component_name: 'RunDetailPage',
        entry_file: 'RunDetailPage.vue',
        route_path: '/plugins/example-agent/runs/:runId',
      }],
    })
    mocks.loadPluginVueComponent.mockResolvedValue(defineComponent({
      props: {
        runId: { type: String, required: true },
      },
      setup(props) {
        return () => h('div', { class: 'run-id' }, props.runId)
      },
    }))

    const wrapper = mount(PluginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'v-icon': { template: '<span><slot /></span>' },
          'v-progress-circular': { template: '<span />' },
        },
      },
    })

    await flushPromises()

    expect(wrapper.find('.run-id').text()).toBe('run-123')
  })

  it('does not load plugin pages from the legacy bare array response', async () => {
    mocks.getPluginFrontendApi.mockResolvedValue([{
      plugin_id: 'example-agent',
      component_type: 'page',
      component_name: 'LegacyBareArrayPage',
      entry_file: 'LegacyBareArrayPage.vue',
      route_path: '/plugins/example-agent/page',
    }])

    mount(PluginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'v-icon': { template: '<span><slot /></span>' },
          'v-progress-circular': { template: '<span />' },
        },
      },
    })

    await flushPromises()

    expect(mocks.loadPluginVueComponent).not.toHaveBeenCalled()
  })

  it('reuses plugin page metadata resolved by the router guard', async () => {
    mocks.route.meta = {
      pluginPageComponent: {
        plugin_id: 'example-agent',
        component_type: 'page',
        component_name: 'RoutedPage',
        entry_file: 'RoutedPage.vue',
        route_path: '/plugins/example-agent/page',
      },
    }
    mocks.loadPluginVueComponent.mockResolvedValue(defineComponent({
      setup() {
        return () => h('div', { class: 'routed-plugin-page' }, 'routed page')
      },
    }))

    const wrapper = mount(PluginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'v-icon': { template: '<span><slot /></span>' },
          'v-progress-circular': { template: '<span />' },
        },
      },
    })

    await flushPromises()

    expect(mocks.getPluginFrontendApi).not.toHaveBeenCalled()
    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith(
      'example-agent',
      'RoutedPage.vue',
      expect.objectContaining({ component_name: 'RoutedPage' }),
    )
    expect(wrapper.find('.routed-plugin-page').exists()).toBe(true)
  })
})
