import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import QuickShortcuts from './system/QuickShortcuts.vue'
import NodeOverview from './node_manager/NodeOverview.vue'
import QuickStats from './node_manager/QuickStats.vue'
import NodeList from './node_manager/NodeList.vue'

vi.mock('@/shared/session/user', () => ({
  hasPermission: vi.fn(() => true),
}))

describe('Dashboard shortcuts and navigation interactions', () => {
  const createMockRouter = () => ({
    push: vi.fn().mockReturnValue(Promise.resolve()),
    resolve: vi.fn((loc: any) => ({ matched: [{}], meta: {} })),
  })

  it('QuickShortcuts renders tiles and triggers push on click', async () => {
    const router = createMockRouter()
    const wrapper = mount(QuickShortcuts, {
      props: {
        dashboardLayout: {},
        dashboardModule: {},
        dashboardData: {},
      },
      global: {
        mocks: {
          $router: router,
        },
        stubs: {
          'v-icon': true,
        },
      },
    })

    const buttons = wrapper.findAll('.quick-shortcuts__tile')
    expect(buttons.length).toBeGreaterThanOrEqual(8)

    await buttons[0].trigger('click')
    expect(router.push).toHaveBeenCalledWith({ name: 'nodeList' })
  })

  it('NodeOverview triggers status-filtered navigation when tiles are clicked', async () => {
    const router = createMockRouter()
    const wrapper = mount(NodeOverview, {
      props: {
        dashboardLayout: {},
        dashboardModule: {},
        dashboardData: {
          summary: {
            node_count: 10,
            node_online_count: 8,
            node_offline_count: 1,
            node_warning_count: 1,
          },
        },
      },
      global: {
        mocks: {
          $router: router,
        },
        stubs: {
          'v-icon': true,
          EChart: { template: '<div class="echart-stub" />' },
        },
      },
    })

    const tiles = wrapper.findAll('.node-overview__kpi-col')
    expect(tiles.length).toBe(3)

    await tiles[0].trigger('click')
    expect(router.push).toHaveBeenCalledWith({
      name: 'nodeList',
      query: { search: 'status:online' },
    })

    await tiles[1].trigger('click')
    expect(router.push).toHaveBeenCalledWith({
      name: 'nodeList',
      query: { search: 'status:offline' },
    })

    await tiles[2].trigger('click')
    expect(router.push).toHaveBeenCalledWith({
      name: 'nodeList',
      query: { search: 'status:warning' },
    })
  })

  it('QuickStats navigates to node control when alarm item is clicked', async () => {
    const router = createMockRouter()
    const wrapper = mount(QuickStats, {
      props: {
        dashboardLayout: {},
        dashboardModule: {},
        dashboardData: {
          summary: {
            active_alarms: 1,
            unread_messages: 2,
            enabled_group_tasks: 3,
          },
          items: [
            {
              id: 101,
              node_uuid: 'node-abc-001',
              node_name: 'gpu-worker-1',
              level: 'error',
              description: 'GPU 温度过高',
            },
          ],
        },
      },
      global: {
        mocks: {
          $router: router,
        },
        stubs: {
          'v-icon': true,
        },
      },
    })

    const alarmItem = wrapper.find('.quick-stats__alarm-item')
    expect(alarmItem.exists()).toBe(true)

    await alarmItem.trigger('click')
    expect(router.push).toHaveBeenCalledWith({
      name: 'nodeControl',
      hash: '#node-abc-001',
    })
  })

  it('NodeList row opens node workspace and terminal button opens terminal panel', async () => {
    const router = createMockRouter()
    const wrapper = mount(NodeList, {
      props: {
        dashboardLayout: {},
        dashboardModule: {},
        dashboardData: {
          summary: { total: 2 },
          items: [
            {
              uuid: 'node-xyz-001',
              name: 'edge-01',
              auth_ip: '192.168.1.10',
              online: true,
              warning: false,
            },
          ],
        },
      },
      global: {
        mocks: {
          $router: router,
        },
        stubs: {
          'v-icon': true,
        },
      },
    })

    const terminalBtn = wrapper.find('.node-health-item__action-btn')
    expect(terminalBtn.exists()).toBe(true)
    await terminalBtn.trigger('click')

    expect(router.push).toHaveBeenCalledWith({
      name: 'nodeControl',
      query: { panel: 'terminal', uuid: 'node-xyz-001' },
    })

    const row = wrapper.find('.node-health-item')
    await row.trigger('click')
    expect(router.push).toHaveBeenCalledWith({
      name: 'nodeControl',
      hash: '#node-xyz-001',
    })
  })

  it('NodeOverview separates online/offline partition bar from overlapping warnings with clear legend and amber/emerald gauge colors', () => {
    const router = createMockRouter()
    const wrapper = mount(NodeOverview, {
      props: {
        dashboardLayout: {},
        dashboardModule: {},
        dashboardData: {
          summary: {
            node_count: 6,
            node_online_count: 1,
            node_offline_count: 5,
            node_warning_count: 1,
          },
        },
      },
      global: {
        mocks: {
          $router: router,
        },
        stubs: {
          'v-icon': true,
          EChart: {
            name: 'EChart',
            props: ['option'],
            template: '<div class="echart-stub" />',
          },
        },
      },
    })

    const segments = wrapper.findAll('.node-overview__bar-segment')
    expect(segments).toHaveLength(3)
    expect(segments[0].classes()).toContain('node-overview__bar-segment--online')
    expect(segments[0].attributes('style')).toContain('flex-grow: 1')
    expect(segments[1].classes()).toContain('node-overview__bar-segment--offline')
    expect(segments[1].attributes('style')).toContain('flex-grow: 5')
    expect(segments[2].classes()).toContain('node-overview__bar-segment--warning')
    expect(segments[2].attributes('style')).toContain('flex-grow: 1')

    const text = wrapper.text()
    expect(text).toContain('在线 1 (16.7%)')
    expect(text).toContain('离线 5 (83.3%)')
    expect(text).toContain('告警 1 台')
    expect(text).not.toContain('异常待排查')

    const echart = wrapper.findComponent({ name: 'EChart' })
    const option = echart.props('option') as { series?: Array<{ progress?: { itemStyle?: { color?: string } } }> }
    expect(option.series?.[0]?.progress?.itemStyle?.color).toBe('#F59E0B')
  })
})
