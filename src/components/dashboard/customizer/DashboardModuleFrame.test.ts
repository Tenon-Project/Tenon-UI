import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DashboardModuleFrame from './DashboardModuleFrame.vue'

const stubs = {
  DashboardFallback: { template: '<div />' },
  MetadataRenderer: {
    name: 'MetadataRenderer',
    props: ['timeRange'],
    template: '<div />',
  },
  PluginModuleRenderer: { template: '<div />' },
  CustomModuleRenderer: { template: '<div />' },
  'v-icon': {
    props: ['icon'],
    template: '<i :data-icon="icon" />',
  },
  'v-tooltip': { template: '<span><slot /></span>' },
}

const mountFrame = (moduleType: string, moduleData: Record<string, unknown> = {}) => mount(DashboardModuleFrame, {
  props: {
    item: {
      id: `${moduleType}.1`,
      moduleType,
      displayMode: 'card',
      displayConfig: {},
    },
    definition: {
      moduleType,
      component: 'metadata',
      presentation: {
        title: moduleType,
        icon: 'mdi-view-dashboard-outline',
        color: 'primary',
      },
    },
    moduleData,
  },
  global: { stubs },
})

describe('DashboardModuleFrame header actions', () => {
  it('uses one header-controls slot for every right-side control', () => {
    const status = mountFrame('builtin.node_overview')
    const range = mountFrame('builtin.statistics')
    const action = mountFrame('builtin.messages')

    expect(status.find('.dashboard-module-frame__header-controls .dashboard-module-frame__action').exists()).toBe(true)
    expect(range.find('.dashboard-module-frame__header-controls .dashboard-module-frame__range').exists()).toBe(true)
    expect(action.find('.dashboard-module-frame__header-controls .dashboard-module-frame__action').exists()).toBe(true)
  })

  it.each([
    ['builtin.node_overview', 'flush'],
    ['builtin.quick_stats', 'flush'],
    ['builtin.cluster_task_status', 'flush'],
    ['builtin.cluster_task_trend', 'flush'],
    ['builtin.cluster_health_overview', 'flush'],
    ['builtin.cluster_consistency', 'flush'],
    ['builtin.cluster_availability', 'flush'],
    ['builtin.audit_log_stream', 'flush'],
    ['builtin.arch_distribution', 'flush'],
    ['builtin.node_list', 'inline'],
    ['builtin.messages', 'inline'],
    ['builtin.web_incidents', 'inline'],
    ['builtin.web_uptime_rank', 'inline'],
    ['builtin.web_endpoint_status', 'inline'],
    ['builtin.recent_events', 'inset'],
    ['builtin.recent_tasks', 'inset'],
    ['builtin.audit_heatmap', 'inset'],
    ['builtin.statistics', 'inset'],
    ['builtin.cluster_distribution', 'inset'],
  ])('assigns %s to the shared %s content template', (moduleType, layout) => {
    const wrapper = mountFrame(moduleType)

    expect(wrapper.classes()).toContain(`dashboard-module-frame--content-${layout}`)
  })

  it('renders informational labels without turning them into buttons', () => {
    const wrapper = mountFrame('builtin.node_overview')

    expect(wrapper.get('.dashboard-module-frame__action').element.tagName).toBe('SPAN')
    expect(wrapper.get('.dashboard-module-frame__action').text()).toContain('刚刚更新')
    expect(wrapper.find('.dashboard-module-frame__action--button').exists()).toBe(false)
  })

  it('does not render the old decorative quick-stats menu button', () => {
    const wrapper = mountFrame('builtin.quick_stats')

    expect(wrapper.find('.dashboard-module-frame__action').exists()).toBe(false)
  })

  it('emits the message action from the real button', async () => {
    const wrapper = mountFrame('builtin.messages')

    const action = wrapper.get('button.dashboard-module-frame__action')
    expect(action.text()).toContain('全部已读')
    await action.trigger('click')

    expect(wrapper.emitted('header-action')).toEqual([[{ action: 'mark-messages-read' }]])
    expect(wrapper.emitted('select')).toBeUndefined()
  })

  it('passes the selected time range into the metadata renderer', async () => {
    const wrapper = mountFrame('builtin.statistics')
    const range = wrapper.get('select.dashboard-module-frame__range')

    expect(wrapper.get('.dashboard-module-frame__range-icon').attributes('data-icon')).toBe('mdi-chevron-down')
    expect((range.element as HTMLSelectElement).value).toBe('60')
    expect(range.text()).toContain('近 15 分钟')
    expect(range.text()).toContain('近 1 小时')

    await range.setValue('15')

    expect(wrapper.getComponent({ name: 'MetadataRenderer' }).props('timeRange')).toBe('15')
    expect(wrapper.emitted('select')).toBeUndefined()
  })

  it('turns live status into a pause and resume control', async () => {
    const wrapper = mountFrame('builtin.audit_log_stream')
    const action = wrapper.get('button.dashboard-module-frame__action')

    expect(action.text()).toContain('实时')
    expect(action.attributes('aria-pressed')).toBe('true')
    await action.trigger('click')

    expect(wrapper.emitted('header-action')).toEqual([[{ action: 'toggle-live' }]])

    await wrapper.setProps({ livePaused: true })
    expect(action.text()).toContain('已暂停')
    expect(action.attributes('aria-pressed')).toBe('false')
  })

  it('emits refresh for cluster consistency', async () => {
    const cluster = mountFrame('builtin.cluster_consistency')
    await cluster.get('button.dashboard-module-frame__action').trigger('click')
    expect(cluster.emitted('header-action')).toEqual([[{ action: 'refresh-data' }]])

  })

  it('uses plugin-declared content layout and header actions without host module branches', async () => {
    const wrapper = mount(DashboardModuleFrame, {
      props: {
        item: { id: 'plugin.example.overview.1', moduleType: 'plugin.example.overview', displayConfig: {} },
        definition: {
          moduleType: 'plugin.example.overview',
          component: 'plugin',
          presentation: {
            title: '概览',
            contentLayout: 'inline',
            iconOverlay: 'mdi-puzzle-outline',
            headerAction: { icon: 'mdi-refresh', iconOnly: true, actionable: true, action: 'refresh' },
          },
        },
      },
      global: { stubs },
    })

    expect(wrapper.classes()).toContain('dashboard-module-frame--content-inline')
    expect(wrapper.find('[data-icon="mdi-puzzle-outline"]').exists()).toBe(true)
    await wrapper.get('button.dashboard-module-frame__action').trigger('click')
    expect(wrapper.emitted('header-action')).toEqual([[{ action: 'refresh' }]])
  })
})
