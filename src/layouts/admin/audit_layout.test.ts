import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  listPluginFrontendComponents: vi.fn(),
  loadPluginVueComponent: vi.fn(),
  hasPermission: vi.fn(),
  route: { query: {} as Record<string, string> },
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

vi.mock('@/shared/session/user', () => ({
  hasPermission: (...args: any[]) => mocks.hasPermission(...args),
}))

vi.mock('vue3-eventbus', () => ({
  default: {
    on: vi.fn(),
    off: vi.fn(),
  },
}))

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
}))

vi.mock('@/components/tables/auditPage/userSessionLog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/tables/auditPage/nodeSessionLog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/tables/auditPage/clusterTaskAudit.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/tables/auditPage/operationLog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/tables/auditPage/systemLog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/tables/auditPage/accessLog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/tables/auditPage/fileChangeLog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/tables/auditPage/terminalCommandAudit.vue', () => ({ default: { template: '<div />' } }))
// 统一事件列表自带筛选器与 Vuetify 依赖；本测试只验证 tab 结构，故一并 mock。
vi.mock('@/components/tables/auditPage/AuditEventList.vue', () => ({ default: { template: '<div />' } }))
// Agent 审计 tab 是宿主的固定入口（不再经插件清单下发），mock 掉以免
// 这个测试被 Agent 组件的 i18n 依赖牵连。
vi.mock('@/views/agent/AgentAuditTab.vue', () => ({ default: { template: '<div />' } }))

import AuditLayout from './audit_layout.vue'
import bus from 'vue3-eventbus'
import busConstant from '@/scripts/constant/bus_constant'

describe('audit_layout plugin tabs', () => {
  it('appends permitted plugin audit tabs', async () => {
    mocks.listPluginFrontendComponents.mockResolvedValue([{
      plugin_id: 'example-agent',
      component_name: 'AgentAuditTab',
      component_type: 'audit_tab',
      entry_file: 'AgentAuditTab.vue',
      title: 'Agent审计',
      icon: 'mdi-shield-robot-outline',
      required_permission: 'plugin.example-agent.manage',
    }])
    mocks.hasPermission.mockReturnValue(true)
    mocks.loadPluginVueComponent.mockResolvedValue(defineComponent({
      setup() {
        return () => h('section', { class: 'agent-audit-tab' }, 'agent audit tab')
      },
    }))

    const wrapper = mount(AuditLayout, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'v-tabs': { template: '<div><slot /></div>' },
          'v-tab': { template: '<button><slot /></button>' },
          'v-window': { template: '<div><slot /></div>' },
          'v-window-item': { template: '<div><slot /></div>' },
          'v-icon': { template: '<i />' },
        },
        directives: {
          permission: () => {},
        },
      },
    })

    await flushPromises()

    expect(mocks.listPluginFrontendComponents).toHaveBeenCalledWith('audit_tab')
    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith(
      'example-agent',
      'AgentAuditTab.vue',
      expect.objectContaining({ component_name: 'AgentAuditTab' }),
    )
    expect(wrapper.text()).not.toContain('audit.filters.node')
    expect(wrapper.text()).not.toContain('audit.actions.exportCsv')
    expect(wrapper.text()).toContain('Agent审计')
    expect(wrapper.find('.agent-audit-tab').exists()).toBe(true)
  })

  it('shows the host-owned agent audit tab even without plugin components', async () => {
    // Agent 运行时迁入宿主后，审计入口不再依赖插件清单下发。
    mocks.listPluginFrontendComponents.mockResolvedValue([])
    mocks.hasPermission.mockImplementation((code: string) => code === 'agent.use')

    const wrapper = mount(AuditLayout, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          'v-tabs': { template: '<div><slot /></div>' },
          'v-tab': { template: '<button><slot /></button>' },
          'v-window': { template: '<div><slot /></div>' },
          'v-window-item': { template: '<div><slot /></div>' },
          'v-icon': { template: '<i />' },
        },
        directives: { permission: () => {} },
      },
    })

    await flushPromises()

    expect(mocks.listPluginFrontendComponents).toHaveBeenCalledWith('audit_tab')
    // tab 标题来自语言包 key；宿主组件已挂载即可证明入口存在。
    expect(wrapper.text()).toContain('agent.config.audit.title')
  })

  it('discards a stale plugin tab after the menu unload update', async () => {
    const widget = {
      plugin_id: 'example-agent',
      component_name: 'AgentAuditTab',
      component_type: 'audit_tab',
      entry_file: 'AgentAuditTab.vue',
      title: '陈旧审计',
    }
    let resolveOld!: (value: unknown) => void
    mocks.listPluginFrontendComponents.mockResolvedValueOnce([widget]).mockResolvedValueOnce([])
    mocks.hasPermission.mockReturnValue(true)
    mocks.loadPluginVueComponent.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
    const wrapper = mount(AuditLayout, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          'v-tabs': { template: '<div><slot /></div>' },
          'v-tab': { template: '<button><slot /></button>' },
          'v-window': { template: '<div><slot /></div>' },
          'v-window-item': { template: '<div><slot /></div>' },
          'v-icon': { template: '<i />' },
        },
        directives: { permission: () => {} },
      },
    })
    await flushPromises()
    const update = vi.mocked(bus.on).mock.calls.filter((call: unknown[]) => call[0] === busConstant.UPDATE_PLUGIN_MENU).at(-1)?.[1]
    expect(update).toBeDefined()
    update!()
    await flushPromises()
    resolveOld(defineComponent({ setup: () => () => h('button', { class: 'stale-audit-tab' }, 'stale') }))
    await flushPromises()
    expect(wrapper.find('.stale-audit-tab').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('陈旧审计')
    wrapper.unmount()
  })

})
