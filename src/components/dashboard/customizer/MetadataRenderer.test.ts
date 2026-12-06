import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import MetadataRenderer from './MetadataRenderer.vue'

const definition = {
  moduleType: 'builtin.audit_heatmap',
  presentation: {
    color: 'secondary',
    defaultDisplayMode: 'chart',
  },
}

const item = {
  id: 'builtin.audit_heatmap.1',
  moduleType: 'builtin.audit_heatmap',
  displayMode: 'chart',
  displayConfig: {},
  dataConfig: {},
}

const source = {
  fields: [{ key: 'matrix', label: '操作热力', color: 'secondary', valueType: 'matrix' }],
  defaultFields: ['matrix'],
}

const matrix = (value: number) => Array.from(
  { length: 7 },
  (_, row) => Array.from({ length: 24 }, (_, hour) => row === 4 && hour === 2 ? value : 0),
)

describe('MetadataRenderer statistics chart', () => {
  const statisticsDefinition = {
    moduleType: 'builtin.statistics',
    presentation: {
      color: 'primary',
      defaultDisplayMode: 'chart',
    },
  }

  const statisticsItem = {
    id: 'builtin.statistics.1',
    moduleType: 'builtin.statistics',
    displayMode: 'chart',
    displayConfig: {
      fields: {
        API_Speed: { color: 'primary' },
        alarm_trend: { color: 'error' },
      },
    },
    dataConfig: { fields: ['API_Speed', 'alarm_trend'] },
  }

  const statisticsSource = {
    fields: [
      { key: 'API_Speed', label: '接口请求量', color: 'primary', valueType: 'series', selected: true },
      { key: 'alarm_trend', label: '告警趋势', color: 'error', valueType: 'series', selected: true },
    ],
    defaultFields: ['API_Speed', 'alarm_trend'],
  }

  it('renders the platform trend with the chart component instead of hand-drawn svg points', () => {
    const wrapper = mount(MetadataRenderer, {
      props: {
        item: statisticsItem,
        definition: statisticsDefinition,
        dataSource: statisticsSource,
        timeRange: '60',
        moduleData: {
          summary: {
            API_Speed: {
              '06/05': 0,
              '06/06': 0,
              '06/07': 0,
              '06/08': 0,
              '06/09': 0,
              '06/10': 0,
              '06/11': 22,
            },
            alarm_trend: {
              '06/05': 0,
              '06/06': 0,
              '06/07': 0,
              '06/08': 0,
              '06/09': 0,
              '06/10': 0,
              '06/11': 0,
            },
          },
        },
      },
      global: {
        stubs: {
          GeneralChart: {
            name: 'GeneralChart',
            props: ['datasets', 'labels', 'fill', 'paused', 'options'],
            template: '<div class="general-chart-stub" />',
          },
          'v-icon': { template: '<i />' },
          'v-tooltip': { template: '<span><slot /></span>' },
        },
      },
    })

    expect(wrapper.find('.metadata-statistics__chart-svg').exists()).toBe(false)
    const chart = wrapper.getComponent({ name: 'GeneralChart' })
    expect(chart.props('labels')).toEqual(['06/05', '06/06', '06/07', '06/08', '06/09', '06/10', '06/11'])
    expect(chart.props('datasets')).toHaveLength(2)
    expect(chart.props('datasets')[0]).toMatchObject({
      label: '接口请求量',
      data: [0, 0, 0, 0, 0, 0, 22],
      area: true,
      pointRadius: 4,
    })
    expect(chart.props('options')).toMatchObject({
      xAxis: {
        axisLabel: { show: true },
      },
    })
  })
})

describe('MetadataRenderer audit heatmap', () => {
  it('uses the selected range and exposes cell details on click', async () => {
    const push = vi.fn()
    const wrapper = mount(MetadataRenderer, {
      props: {
        item,
        definition,
        dataSource: source,
        timeRange: '30',
        moduleData: {
          summary: {
            today_count: 3,
            ranges: {
              7: { days: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'], hours: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')), matrix: matrix(7) },
              30: {
                days: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
                hours: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')),
                matrix: matrix(30),
                range_start: '2026-05-14T03:30:00+08:00',
                range_end: '2026-06-13T03:30:00+08:00',
              },
            },
          },
        },
      },
      global: {
        stubs: {
          GeneralChart: { template: '<div />' },
          'v-icon': { template: '<i />' },
          'v-tooltip': { template: '<span><slot /></span>' },
        },
        mocks: {
          $router: { push },
        },
      },
    })

    expect(wrapper.findAll('.metadata-audit-heatmap__cell')).toHaveLength(7 * 24)

    const target = wrapper.get('button[aria-label="周五 02:00 至 03:00，共 30 次操作"]')
    expect(target.attributes('title')).toContain('点击查看对应审计日志')
    await target.trigger('click')

    expect(wrapper.get('.metadata-audit-heatmap__detail').text()).toContain('周五 02:00 - 03:00')
    expect(wrapper.get('.metadata-audit-heatmap__detail').text()).toContain('30 次操作')
    expect(push).toHaveBeenCalledWith({
      name: 'audit',
      query: {
        tab: 'operation_log',
        audit_start: '2026-05-14T03:30:00+08:00',
        audit_end: '2026-06-13T03:30:00+08:00',
        audit_weekday: '4',
        audit_hour: '2',
      },
    })
  })
})

describe('MetadataRenderer website incidents', () => {
  it('formats an incident start instant in the browser instead of slicing the ISO offset', () => {
    const wrapper = mount(MetadataRenderer, {
      props: {
        item: {
          id: 'builtin.web_incidents.1',
          moduleType: 'builtin.web_incidents',
          displayMode: 'card',
          displayConfig: {},
          dataConfig: {},
        },
        definition: { moduleType: 'builtin.web_incidents' },
        moduleData: {
          items: [{
            site_name: 'example.test',
            endpoint_name: 'health',
            error_type: 'timeout',
            duration_seconds: 90,
            start_time: '2025-01-15T14:30:00+00:00',
          }],
        },
      },
      global: {
        stubs: { 'v-icon': { template: '<i />' } },
      },
    })

    const startTime = '2025-01-15T14:30:00+00:00'
    expect(wrapper.get('.metadata-web-incidents__row time').text())
      .toBe((wrapper.vm as any).formatCompactTime(startTime))
  })
})
