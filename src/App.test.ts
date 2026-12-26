import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, inject, markRaw, nextTick, reactive } from 'vue'
import { WORKSPACE_ROUTE_LOADING } from '@/shared/layout/workspaceRouteLoading'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const route = {
    name: '' as string | undefined,
    path: '/',
    meta: {} as Record<string, unknown>,
    matched: [] as unknown[],
  }
  let resolveReady: (() => void) | null = null
  const readyPromise = () => new Promise<void>((resolve) => {
    resolveReady = resolve
  })

  return {
    route,
    resolveReady: () => resolveReady?.(),
    router: {
      isReady: vi.fn(readyPromise),
      beforeEach: vi.fn(() => vi.fn()),
      afterEach: vi.fn(() => vi.fn()),
      onError: vi.fn(() => vi.fn()),
    },
  }
})

vi.mock('vue-router', () => ({
  useRoute: () => reactive(mocks.route),
  useRouter: () => mocks.router,
}))

vi.mock('@/layouts/default/Header.vue', () => ({
  default: { template: '<header data-test="layout-header" />' },
}))

vi.mock('@/layouts/AuthLayout.vue', () => ({
  default: { template: '<div data-test="auth-layout-shell"><router-view /></div>' },
}))

vi.mock('@/components/plugin/PluginGlobalWidgets.vue', () => ({
  default: { template: '<div data-test="plugin-global-widgets" />' },
}))

vi.mock('@/features/guard-cards/surfaces/GuardSelfConfirmationHost.vue', () => ({
  default: { template: '<div data-test="guard-self-confirmation-host" />' },
}))

vi.mock('@/shared/session/user', () => ({ hasPermission: () => true }))
vi.mock('@/views/agent/composables/useAgentPreferences', () => ({
  useAgentPreferences: () => ({ dockVisible: { value: true }, load: vi.fn() }),
}))
vi.mock('@/views/agent/AgentChatDock.vue', () => ({
  default: { template: '<div data-test="agent-chat-dock" />' },
}))

import App from './App.vue'

describe('App loading surface', () => {
  beforeEach(() => {
    mocks.route.meta = {}
    mocks.route.matched = []
    delete (mocks.route as Record<string, unknown>).name
    mocks.router.isReady.mockClear()
    mocks.router.beforeEach.mockClear()
    mocks.router.afterEach.mockClear()
    mocks.router.onError.mockClear()
  })

  it('登录完成前不挂载助手，进入业务页面后允许打开小窗', async () => {
    const route = reactive(mocks.route)
    const wrapper = mount(App, { global: { stubs: {
      'v-app': { template: '<div><slot /></div>' },
      'v-main': { template: '<main><slot /></main>' },
      'router-view': true, SystemLoadingPage: true,
    } } })
    const dock = () => wrapper.find('[data-test="agent-chat-dock"]').exists()
    expect(dock()).toBe(false)
    mocks.resolveReady()
    await flushPromises()
    expect(dock()).toBe(false)
    route.matched = [{}]
    for (const name of ['login', 'forgotPassword', 'init_user', 'two_factor_required']) {
      route.name = name
      route.meta = { hide_app_bar: true }
      await nextTick()
      expect(dock()).toBe(false)
    }
    route.name = 'dashboard'
    route.meta = {}
    await nextTick()
    expect(dock()).toBe(true)
    wrapper.unmount()
  })

  it('shows the system loading page until the router is ready', async () => {
    const wrapper = mount(App, {
      global: {
        stubs: {
          'v-app': { template: '<div><slot /></div>' },
          'v-main': { template: '<main><slot /></main>' },
          'router-view': { template: '<div data-test="route-view" />' },
          SystemLoadingPage: { template: '<div data-test="system-loading-page" />' },
        },
      },
    })

    expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="route-view"]').exists()).toBe(false)

    mocks.resolveReady()
    await flushPromises()

    expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="route-view"]').exists()).toBe(true)
  })

  it('shows the system loading page only after the 400ms anti-flicker delay during a slow route change', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = mount(App, {
        global: {
          stubs: {
            'v-app': { template: '<div><slot /></div>' },
            'v-main': { template: '<main><slot /></main>' },
            'router-view': { template: '<div data-test="route-view" />' },
            SystemLoadingPage: { template: '<div data-test="system-loading-page" />' },
          },
        },
      })
      mocks.resolveReady()
      await flushPromises()

      const beforeEach = (mocks.router.beforeEach.mock.calls as unknown as Function[][])[0]?.[0]
      const afterEach = (mocks.router.afterEach.mock.calls as unknown as Function[][])[0]?.[0]

      if (!beforeEach || !afterEach) {
        throw new Error('router loading hooks were not registered')
      }

      beforeEach.apply(null, [
        { name: 'nodeList', path: '/node_manager/nodeList' },
        { name: 'dashboard', path: '/dashboard' },
      ])
      await nextTick()

      // 400ms 内快速路由保持现有页面不闪屏
      expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="route-view"]').exists()).toBe(true)

      vi.advanceTimersByTime(400)
      await nextTick()

      expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(true)
      expect(wrapper.find('[data-test="route-view"]').exists()).toBe(false)

      afterEach.apply(null, [])
      await nextTick()

      expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="route-view"]').exists()).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the workspace root on slow nested navigation and ignores cancellation of an older navigation', async () => {
    vi.useFakeTimers()
    const Probe = defineComponent({
      setup() { return { loading: inject(WORKSPACE_ROUTE_LOADING) } },
      template: '<div data-test="workspace-loading-probe">{{ loading }}</div>',
    })
    const wrapper = mount(App, { global: { stubs: {
      'v-app': { template: '<div><slot /></div>' },
      'v-main': { template: '<main><slot /></main>' },
      'router-view': Probe,
      SystemLoadingPage: { template: '<div data-test="system-loading-page" />' },
    } } })
    try {
      mocks.resolveReady()
      await flushPromises()
      const before = (mocks.router.beforeEach.mock.calls as unknown as Function[][])[0]![0]!
      const after = (mocks.router.afterEach.mock.calls as unknown as Function[][])[0]![0]!
      const parent = { name: 'clusterWorkspace', path: '/node_manager/cluster/workspace' }
      const from = { path: parent.path + '/execution', matched: [parent, {}] }
      const to = { path: parent.path + '/actions', fullPath: parent.path + '/actions', matched: [parent, {}] }
      const newer = { path: parent.path + '/tasks', fullPath: parent.path + '/tasks', matched: [parent, {}] }
      before(to, from)
      vi.advanceTimersByTime(400)
      await nextTick()
      expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(false)
      expect(wrapper.get('[data-test="workspace-loading-probe"]').text()).toBe('true')
      before(newer, from)
      after(to)
      vi.advanceTimersByTime(400)
      await nextTick()
      expect(wrapper.get('[data-test="workspace-loading-probe"]').text()).toBe('true')
      after(newer)
      await nextTick()
      expect(wrapper.get('[data-test="workspace-loading-probe"]').text()).toBe('false')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('keeps the mounted page during a query-only navigation', async () => {
    const wrapper = mount(App, {
      global: {
        stubs: {
          'v-app': { template: '<div><slot /></div>' },
          'v-main': { template: '<main><slot /></main>' },
          'router-view': { template: '<div data-test="route-view" />' },
          SystemLoadingPage: { template: '<div data-test="system-loading-page" />' },
        },
      },
    })
    mocks.resolveReady()
    await flushPromises()

    const beforeEach = (mocks.router.beforeEach.mock.calls as unknown as Function[][])[0]?.[0]
    if (!beforeEach) throw new Error('router loading hook was not registered')

    beforeEach.apply(null, [
      { name: 'nodeControl', path: '/node_manager/node' },
      { name: 'nodeControl', path: '/node_manager/node' },
    ])
    await nextTick()

    expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="route-view"]').exists()).toBe(true)
  })

  it('hides global tools while the account initialization flow is active', async () => {
    Object.assign(mocks.route, {
      name: 'init_user',
      path: '/init_user',
      meta: { hide_sidebar: true, hide_app_bar: true },
    })
    const wrapper = mount(App, {
      global: {
        stubs: {
          'v-app': { template: '<div><slot /></div>' },
          'v-main': { template: '<main><slot /></main>' },
          'router-view': { template: '<div data-test="route-view" />' },
          SystemLoadingPage: { template: '<div data-test="system-loading-page" />' },
        },
      },
    })
    mocks.resolveReady()
    await flushPromises()

    expect(wrapper.find('[data-test="plugin-global-widgets"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="agent-chat-dock"]').exists()).toBe(false)
  })

  it('wraps auth_surface routes in AuthLayout without affecting non-auth routes and skips SystemLoadingPage between login and forgotPassword', async () => {
    Object.assign(mocks.route, {
      name: 'login',
      path: '/login',
      meta: { auth_surface: true, hide_sidebar: true, hide_app_bar: true },
    })

    const wrapper = mount(App, {
      global: {
        stubs: {
          'v-app': { template: '<div><slot /></div>' },
          'v-main': { template: '<main><slot /></main>' },
          'router-view': { template: '<div data-test="route-view" />' },
          SystemLoadingPage: { template: '<div data-test="system-loading-page" />' },
        },
      },
    })
    mocks.resolveReady()
    await flushPromises()

    expect(wrapper.find('[data-test="auth-layout-shell"]').exists()).toBe(true)

    const beforeEach = (mocks.router.beforeEach.mock.calls as unknown as Function[][])[0]?.[0]
    const afterEach = (mocks.router.afterEach.mock.calls as unknown as Function[][])[0]?.[0]
    if (!beforeEach || !afterEach) throw new Error('router loading hooks were not registered')

    beforeEach.apply(null, [
      { name: 'forgotPassword', path: '/forgot-password', meta: { auth_surface: true } },
      { name: 'login', path: '/login', meta: { auth_surface: true } },
    ])
    await nextTick()
    expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="auth-layout-shell"]').exists()).toBe(true)

    beforeEach.apply(null, [
      { name: 'login', path: '/login', meta: { auth_surface: true } },
      { name: 'forgotPassword', path: '/forgot-password', meta: { auth_surface: true } },
    ])
    await nextTick()
    expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="auth-layout-shell"]').exists()).toBe(true)

    vi.useFakeTimers()
    try {
      beforeEach.apply(null, [
        { name: 'dashboard', path: '/', meta: {} },
        { name: 'login', path: '/login', meta: { auth_surface: true } },
      ])
      vi.advanceTimersByTime(400)
      await nextTick()
      expect(wrapper.find('[data-test="system-loading-page"]').exists()).toBe(true)
    } finally {
      vi.useRealTimers()
    }

    mocks.route.name = 'install'
    mocks.route.path = '/install'
    mocks.route.meta = { hide_sidebar: true, hide_app_bar: true }
    const installWrapper = mount(App, {
      global: {
        stubs: {
          'v-app': { template: '<div><slot /></div>' },
          'v-main': { template: '<main><slot /></main>' },
          'router-view': { template: '<div data-test="route-view" />' },
          SystemLoadingPage: { template: '<div data-test="system-loading-page" />' },
        },
      },
    })
    mocks.resolveReady()
    await flushPromises()
    expect(installWrapper.find('[data-test="auth-layout-shell"]').exists()).toBe(false)
    expect(installWrapper.find('[data-test="route-view"]').exists()).toBe(true)
  })

  it('locks leaving route width and position before absolute leave transition and reuses nested layout shells', async () => {
    const LeavingPage = markRaw({ template: '<section class="sm-page" data-test="page-a">A</section>' })
    const NextPage = markRaw({ template: '<section class="sm-page" data-test="page-b">B</section>' })
    const active = reactive<{ Component: any; route: { path: string; matched: Array<{ path: string }> } }>({
      Component: LeavingPage,
      route: { path: '/dashboard', matched: [{ path: '/dashboard' }] },
    })

    const wrapper = mount(App, {
      global: {
        stubs: {
          'v-app': { template: '<div><slot /></div>' },
          'v-main': { template: '<main><slot /></main>' },
          SystemLoadingPage: true,
          'router-view': {
            setup(_, { slots }) {
              return () => slots.default?.({ Component: active.Component, route: active.route })
            },
          },
          Transition: {
            name: 'Transition',
            emits: ['before-leave', 'after-leave', 'leave-cancelled'],
            template: '<div><slot /></div>',
          },
        },
      },
    })

    mocks.resolveReady()
    await flushPromises()

    const pageEl = wrapper.find('[data-test="page-a"]').element as HTMLElement
    Object.defineProperty(pageEl, 'offsetLeft', { configurable: true, value: 180 })
    Object.defineProperty(pageEl, 'offsetTop', { configurable: true, value: 24 })
    Object.defineProperty(pageEl, 'offsetWidth', { configurable: true, value: 1600 })

    const transition = wrapper.findComponent({ name: 'Transition' })
    transition.vm.$emit('before-leave', pageEl)

    expect(pageEl.style.boxSizing).toBe('border-box')
    expect(pageEl.style.left).toBe('180px')
    expect(pageEl.style.top).toBe('24px')
    expect(pageEl.style.right).toBe('auto')
    expect(pageEl.style.width).toBe('1600px')
    expect(pageEl.style.maxWidth).toBe('1600px')
    expect(pageEl.style.margin).toBe('0px')

    transition.vm.$emit('after-leave', pageEl)
    expect(pageEl.style.left).toBe('')
    expect(pageEl.style.top).toBe('')
    expect(pageEl.style.width).toBe('')
    expect(pageEl.style.maxWidth).toBe('')
    expect(pageEl.style.margin).toBe('')

    const shell = markRaw({ template: '<section data-test="workspace-shell" />' })
    active.Component = shell
    active.route = {
      path: '/node_manager/cluster/workspace/execution',
      matched: [{ path: '/node_manager/cluster/workspace' }, { path: '/node_manager/cluster/workspace/execution' }],
    }
    await nextTick()
    const firstShellEl = wrapper.find('[data-test="workspace-shell"]').element

    active.route = {
      path: '/node_manager/cluster/workspace/actions',
      matched: [{ path: '/node_manager/cluster/workspace' }, { path: '/node_manager/cluster/workspace/actions' }],
    }
    await nextTick()
    expect(wrapper.find('[data-test="workspace-shell"]').element).toBe(firstShellEl)

    active.Component = NextPage
    active.route = { path: '/settings', matched: [{ path: '/settings' }] }
    await nextTick()
    expect(wrapper.find('[data-test="page-b"]').exists()).toBe(true)

    wrapper.unmount()
  })
})
