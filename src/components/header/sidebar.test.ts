import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listPluginMenuComponents: vi.fn(),
  invalidatePluginComponentsCatalog: vi.fn(),
  hasPermission: vi.fn(),
  route: {
    path: '/plugins/sample-ops/queue',
    name: null as string | null,
    params: {} as Record<string, string>,
    meta: {} as Record<string, unknown>,
  },
}))

vi.mock('@/scripts/plugins/runtimeLoader', () => ({
  listPluginMenuComponents: () => mocks.listPluginMenuComponents(),
  invalidatePluginComponentsCatalog: () => mocks.invalidatePluginComponentsCatalog(),
  // sidebar.vue 以合并版本号为 computed 依赖，mock 只需提供可读取的 ref 形状
  pluginI18nRevision: { value: 0 },
  // sidebar.vue 在菜单加载后预取声明了菜单标题 key 的插件语言包
  preloadPluginMenuI18n: () => Promise.resolve(),
}))

vi.mock('@/store/webSiteSetting', () => ({
  useWebsiteSettingStore: () => ({
    serverConfig: { installed: true },
  }),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: () => mocks.hasPermission(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ getRoutes: () => [] }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => ({
      'navigation.sections.training': '训练中心',
      'navigation.operations.title': '运维中心',
      'navigation.system.title': '系统管理',
      'navigation.other.title': '更多',
      'navigation.operations.nodeManagement': '节点管理',
      'navigation.sample.operations': '作业管理',
      'navigation.sample.resources': '资源管理',
      'navigation.sample.projects': '项目列表',
      'navigation.sample.queue': '任务队列',
      'navigation.sample.userPools': '用户配额',
      'navigation.sample.devicePools': '设备池',
    }[key] || key),
    te: (key: string) => key.startsWith('navigation.'),
  }),
}))

vi.mock('vue3-eventbus', () => ({
  default: {
    on: vi.fn(),
    off: vi.fn(),
  },
}))

import Sidebar from './sidebar.vue'

const passthroughStub = { template: '<div><slot /></div>' }
const stubs = {
  'v-navigation-drawer': passthroughStub,
  'v-list': { props: ['opened'], template: '<div class="v-list" :data-opened="JSON.stringify(opened || [])"><slot /></div>' },
  'v-list-subheader': { props: ['title'], template: '<div class="v-list-subheader"><slot />{{ title }}</div>' },
  'v-list-group': { props: ['value'], template: '<div class="v-list-group" :data-value="value"><slot name="activator" :props="{}" /><slot /></div>' },
  'v-list-item': { props: ['title', 'to', 'active'], template: '<div class="v-list-item" :data-to="to && to.path" :data-active="String(Boolean(active))">{{ title }}<slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-menu': passthroughStub,
  'v-tooltip': passthroughStub,
  'v-card': passthroughStub,
  'v-btn': passthroughStub,
  'v-icon': { template: '<i />' },
}

describe('header sidebar declarative plugin menu placement', () => {
  it('keeps overflowing drawer content scrollable on desktop and mobile', () => {
    const source = readFileSync('src/components/header/sidebar.vue', 'utf8')

    expect(source).toContain('.custom-drawer :deep(.v-navigation-drawer__content)')
    expect(source).toContain('overflow-y: auto;')
    expect(source).toContain('overflow-x: hidden;')
    expect(source).toContain('scrollbar-width: none;')
    expect(source).toContain('display: none;')
    expect(source).toContain('overflow: visible;')
    expect(source).not.toContain('.custom-drawer :deep(.v-navigation-drawer__content) {\n  overflow: hidden;')
    expect(source).not.toContain('.sidebar-list {\n  width: 300px;\n  min-width: 300px;\n  padding: 10px 12px;\n  overflow: hidden;')
  })

  it('places plugin-declared groups into their requested sections', async () => {
    mocks.hasPermission.mockReturnValue(true)
    mocks.listPluginMenuComponents.mockResolvedValue([
      {
        plugin_id: 'sample-ops',
        component_name: 'SampleProjectsList',
        menu_title: 'fallback-projects',
        menu_title_key: 'navigation.sample.projects',
        menu_icon: 'mdi-rocket-launch',
        menu_order: 70,
        menu_section: 'operations',
        menu_parent: 'sample-operations',
        menu_parent_title: 'fallback-operations',
        menu_parent_title_key: 'navigation.sample.operations',
        menu_parent_icon: 'mdi-rocket-launch',
        menu_parent_order: 70,
        route_path: '/plugins/sample-ops/projects',
      },
      {
        plugin_id: 'sample-ops',
        component_name: 'SampleQueueView',
        menu_title: 'fallback-queue',
        menu_title_key: 'navigation.sample.queue',
        menu_icon: 'mdi-format-list-numbered',
        menu_order: 71,
        menu_section: 'operations',
        menu_parent: 'sample-operations',
        menu_parent_title: 'fallback-operations',
        menu_parent_title_key: 'navigation.sample.operations',
        menu_parent_icon: 'mdi-rocket-launch',
        menu_parent_order: 70,
        route_path: '/plugins/sample-ops/queue',
      },
      {
        plugin_id: 'sample-resources',
        component_name: 'SampleUserPools',
        menu_title: 'fallback-user-pools',
        menu_title_key: 'navigation.sample.userPools',
        menu_icon: 'mdi-account-cash',
        menu_order: 97,
        menu_section: 'system',
        menu_parent: 'sample-resources',
        menu_parent_title: 'fallback-resources',
        menu_parent_title_key: 'navigation.sample.resources',
        menu_parent_icon: 'mdi-tune-vertical',
        menu_parent_order: 97,
        route_path: '/plugins/sample-resources/pools/users',
        required_permission: 'managePlugins',
      },
      {
        plugin_id: 'sample-resources',
        component_name: 'SampleDevicePools',
        menu_title: 'fallback-gpu-pools',
        menu_title_key: 'navigation.sample.devicePools',
        menu_icon: 'mdi-memory',
        menu_order: 98,
        menu_section: 'system',
        menu_parent: 'sample-resources',
        menu_parent_title: 'fallback-resources',
        menu_parent_title_key: 'navigation.sample.resources',
        menu_parent_icon: 'mdi-tune-vertical',
        menu_parent_order: 97,
        route_path: '/plugins/sample-resources/device-pools',
        required_permission: 'plugin.sample-resources.device.read',
      },
      {
        plugin_id: 'legacy-plugin',
        component_name: 'LegacyPage',
        menu_title: '旧插件页面',
        menu_icon: 'mdi-puzzle-outline',
        route_path: '/plugins/legacy-plugin/page',
      },
    ])

    const wrapper = mount(Sidebar, {
      props: { display: false },
      global: {
        stubs,
        mocks: {
          $t: (key: string) => ({
            'navigation.ariaLabel': '侧边菜单',
          }[key] || key),
        },
      },
    })
    await flushPromises()

    const text = wrapper.text()
    const operationsIndex = text.indexOf('运维中心')
    const operationsGroupIndex = text.indexOf('作业管理')
    const systemIndex = text.indexOf('系统管理')
    const resourcesIndex = text.indexOf('资源管理')
    const otherIndex = text.indexOf('更多')

    expect(operationsIndex).toBeGreaterThanOrEqual(0)
    expect(operationsGroupIndex).toBeGreaterThan(operationsIndex)
    expect(text.indexOf('项目列表')).toBeGreaterThan(operationsGroupIndex)
    expect(text.indexOf('任务队列')).toBeGreaterThan(operationsGroupIndex)
    expect(systemIndex).toBeGreaterThan(operationsGroupIndex)
    expect(resourcesIndex).toBeGreaterThan(systemIndex)
    expect(text.indexOf('用户配额')).toBeGreaterThan(resourcesIndex)
    expect(text.indexOf('设备池')).toBeGreaterThan(resourcesIndex)
    expect(otherIndex).toBeGreaterThan(resourcesIndex)
    expect(text.indexOf('旧插件页面')).toBeGreaterThan(otherIndex)
  })

  it('resolves contextual dynamic plugin links and hides unresolved ones', async () => {
    mocks.hasPermission.mockReturnValue(true)
    mocks.route.path = '/plugins/project-system/projects/project-42'
    mocks.route.meta = {
      pluginPageComponent: {
        route_path: '/plugins/project-system/projects/:projectId',
      },
    }
    mocks.listPluginMenuComponents.mockResolvedValue([
      {
        plugin_id: 'sample-importer',
        component_name: 'ProjectImports',
        menu_title: '项目导入',
        route_path: '/plugins/sample-importer/projects/:projectId/imports',
      },
      {
        plugin_id: 'sample-importer',
        component_name: 'RunDetail',
        menu_title: '运行详情',
        route_path: '/plugins/sample-importer/runs/:runId',
      },
    ])

    const wrapper = mount(Sidebar, { props: { display: false }, global: { stubs } })
    await flushPromises()

    expect(wrapper.find('[data-to="/plugins/sample-importer/projects/project-42/imports"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('运行详情')
  })

  it('merges the same declared parent across plugin owners', async () => {
    mocks.hasPermission.mockReturnValue(true)
    mocks.route.path = '/plugins/sample-ops/queue'
    mocks.route.meta = {}
    mocks.listPluginMenuComponents.mockResolvedValue([
      {
        plugin_id: 'plugin-a', component_name: 'PageA', menu_title: '页面 A',
        menu_parent: 'shared-operations', menu_parent_title: '共享管理', route_path: '/plugins/plugin-a/page',
      },
      {
        plugin_id: 'plugin-b', component_name: 'PageB', menu_title: '页面 B',
        menu_parent: 'shared-operations', menu_parent_title: '共享管理', route_path: '/plugins/plugin-b/page',
      },
    ])

    const wrapper = mount(Sidebar, { props: { display: false }, global: { stubs } })
    await flushPromises()

    expect(wrapper.findAll('.v-list-group')).toHaveLength(1)
    expect(wrapper.text()).toContain('页面 A')
    expect(wrapper.text()).toContain('页面 B')
  })

  it('keeps the same declared parent independent across navigation sections', async () => {
    mocks.hasPermission.mockReturnValue(true)
    mocks.listPluginMenuComponents.mockResolvedValue([
      { plugin_id: 'sample-ops', component_name: 'Projects', menu_title: '项目列表', menu_section: 'operations',
        menu_parent: 'shared', menu_parent_title: '代码管理', route_path: '/plugins/sample-ops/projects' },
      { plugin_id: 'sample-ops', component_name: 'Settings', menu_title: '平台设置', menu_section: 'system',
        menu_parent: 'shared', menu_parent_title: '代码管理', route_path: '/plugins/sample-ops/settings' },
    ])
    const wrapper = mount(Sidebar, { props: { display: false }, global: { stubs } })
    await flushPromises()
    const groups = wrapper.findAll('.v-list-group')
    expect(groups).toHaveLength(2)
    expect(new Set(groups.map(group => group.attributes('data-value'))).size).toBe(2)
    expect(wrapper.text()).toContain('项目列表')
    expect(wrapper.text()).toContain('平台设置')
  })

  it('renders the five fixed sections in host-defined order', async () => {
    mocks.hasPermission.mockReturnValue(true)
    mocks.route.path = '/'
    mocks.route.meta = {}
    mocks.listPluginMenuComponents.mockResolvedValue([
      {
        plugin_id: 'sample-train', component_name: 'TrainList', menu_title: '训练项目',
        menu_title_key: '', menu_section: 'training', route_path: '/plugins/sample-ops/list',
      },
      {
        plugin_id: 'sample-ops', component_name: 'OpsList', menu_title: '节点巡检',
        menu_title_key: '', menu_section: 'operations', route_path: '/plugins/sample-ops/list',
      },
      {
        plugin_id: 'sample-admin', component_name: 'AdminList', menu_title: '平台管理',
        menu_title_key: '', menu_section: 'system', route_path: '/plugins/sample-admin/list',
      },
      {
        plugin_id: 'sample-more', component_name: 'MoreList', menu_title: '消息中心示例',
        menu_title_key: '', menu_section: 'other', route_path: '/plugins/sample-more/list',
      },
    ])
    const wrapper = mount(Sidebar, {
      props: { display: false },
      global: {
        stubs,
        mocks: { $t: (key: string) => ({ 'navigation.ariaLabel': '侧边菜单' }[key] || key) },
      },
    })
    await flushPromises()

    const text = wrapper.text()
    const trainCenterIndex = text.indexOf('训练中心')
    const operationsIndex = text.indexOf('运维中心')
    const systemIndex = text.indexOf('系统管理')
    const moreIndex = text.indexOf('更多')
    expect(trainCenterIndex).toBeGreaterThanOrEqual(0)
    expect(text.indexOf('训练项目')).toBeGreaterThan(trainCenterIndex)
    expect(operationsIndex).toBeGreaterThan(trainCenterIndex)
    expect(systemIndex).toBeGreaterThan(operationsIndex)
    expect(moreIndex).toBeGreaterThan(systemIndex)
  })

  it('falls back plugin menu titles to plugin_name then plugin_id', async () => {
    mocks.hasPermission.mockReturnValue(true)
    mocks.route.path = '/'
    mocks.route.meta = {}
    mocks.listPluginMenuComponents.mockResolvedValue([
      {
        plugin_id: 'sample-fallback',
        plugin_name: '示例插件显示名',
        component_name: 'FallbackPage',
        menu_title: '',
        menu_title_key: 'plugin.sample_fallback.menu.title',
        route_path: '/plugins/sample-fallback/page',
        menu_section: 'other',
      },
    ])
    const wrapper = mount(Sidebar, { props: { display: false }, global: { stubs } })
    await flushPromises()

    expect(wrapper.text()).toContain('示例插件显示名')
    expect(wrapper.text()).not.toContain('sample-fallback')
  })

  it('highlights declared parent menu item and opens group on detail subroutes', async () => {
    mocks.hasPermission.mockReturnValue(true)
    mocks.listPluginMenuComponents.mockResolvedValue([
      {
        plugin_id: 'sample-ops',
        component_name: 'Projects',
        menu_title: '项目列表',
        menu_section: 'operations',
        menu_parent: 'sample-operations',
        menu_parent_title: '示例管理',
        menu_parent_title_key: 'navigation.plugin.sampleOperations',
        route_path: '/plugins/sample-ops/projects',
      },
      {
        plugin_id: 'sample-ops',
        component_name: 'Queues',
        menu_title: '队列管理',
        menu_section: 'operations',
        menu_parent: 'sample-operations',
        menu_parent_title: '示例管理',
        menu_parent_title_key: 'navigation.plugin.sampleOperations',
        route_path: '/plugins/sample-ops/queues',
      },
    ])

    const cases = [
      { path: '/plugins/sample-ops/projects/p-1', meta: {} },
      { path: '/plugins/sample-ops/datasets/d-1', meta: { pluginPageComponent: { menu_active_route: '/plugins/sample-ops/projects' } } },
    ]
    for (const testCase of cases) {
      mocks.route.path = testCase.path
      mocks.route.meta = testCase.meta
      const wrapper = mount(Sidebar, { props: { display: false }, global: { stubs } })
      await flushPromises()

      expect(wrapper.find('[data-to="/plugins/sample-ops/projects"]').attributes('data-active')).toBe('true')
      expect(wrapper.find('[data-to="/plugins/sample-ops/queues"]').attributes('data-active')).toBe('false')
      const opened = JSON.parse(wrapper.find('.v-list').attributes('data-opened') || '[]') as string[]
      expect(opened).toContain('operations:plugin-sample-operations')
      wrapper.unmount()
    }
  })

  it('deduplicates repeated plugin menu components returned by catalog', async () => {
    mocks.hasPermission.mockReturnValue(true)
    const entry = {
      plugin_id: 'sample-plugin',
      component_name: 'SampleProjectsList',
      menu_title: '示例项目',
      menu_section: 'sample',
      menu_parent: 'sample-plugin',
      menu_parent_title: '示例管理',
      route_path: '/plugins/sample-plugin/projects',
    }
    mocks.listPluginMenuComponents.mockResolvedValue([entry, { ...entry }])

    const wrapper = mount(Sidebar, { props: { display: false }, global: { stubs } })
    await flushPromises()

    expect(wrapper.findAll('[data-to="/plugins/sample-plugin/projects"]')).toHaveLength(1)
    wrapper.unmount()
  })
})
