import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import TrendLine from '../TrendLine.vue'

const chartStubs = {
  EChart: {
    name: 'EChart',
    props: ['option', 'height', 'fill', 'empty', 'emptyText'],
    template: '<div class="echart-stub" />',
  },
}

const globalOptions = {
  stubs: chartStubs,
  mocks: { $t: (key: string) => key },
}

/** 构造一份带四个时间点的趋势数据。 */
function makeData(values: (number | null)[]) {
  return {
    labels: [
      '2026-12-21T08:00:00+00:00',
      '2026-12-21T08:10:00+00:00',
      '2026-12-21T08:20:00+00:00',
      '2026-12-21T08:30:00+00:00',
    ],
    series: [{ name: 'GPU Server', values }],
  }
}

/** 读取组件交给 EChart 的 option。 */
function chartOption(wrapper: ReturnType<typeof mount>) {
  return (wrapper.vm as unknown as {
    option: {
      series: { name: string; data: (number | null)[] }[]
      yAxis: { axisLabel: { formatter: (value: number) => string } }
      tooltip: { formatter: (params: unknown) => string }
    }
  }).option
}

describe('TrendLine', () => {
  it('keeps the configured unit suffix for percentage charts', async () => {
    const wrapper = mount(TrendLine, {
      props: { data: makeData([40, 55, 50, 60]), unit: '%' },
      global: globalOptions,
    })
    await wrapper.vm.$nextTick()

    const option = chartOption(wrapper)
    expect(option.yAxis.axisLabel.formatter(55)).toBe('55%')
    expect(option.tooltip.formatter([{
      axisValueLabel: '08:10',
      seriesName: 'GPU Server',
      value: 55,
      marker: '',
      dataIndex: 1,
    }])).toContain('GPU Server: 55%')
    wrapper.unmount()
  })

  it('auto-scales raw byte series to GB instead of printing raw bytes with MB', async () => {
    const bytes = 122452008960
    const wrapper = mount(TrendLine, {
      props: { data: makeData([bytes, bytes - 1024 ** 3]), valueFormat: 'bytes' },
      global: globalOptions,
    })
    await wrapper.vm.$nextTick()

    const option = chartOption(wrapper)
    const scaled = option.series[0].data[0] as number
    expect(scaled).toBeCloseTo(114.042320, 6)
    expect(option.yAxis.axisLabel.formatter(scaled)).toBe('114.04 GB')
    const tooltip = option.tooltip.formatter([{
      axisValueLabel: '08:10',
      seriesName: 'GPU Server',
      value: scaled,
      marker: '',
      dataIndex: 0,
    }])
    expect(tooltip).toContain('GPU Server: 114.04 GB')
    expect(tooltip).not.toContain('122452008960')
    wrapper.unmount()
  })

  it('chooses a shared byte unit from the largest value across all series', async () => {
    const wrapper = mount(TrendLine, {
      props: {
        data: {
          labels: ['2026-12-21T08:00:00+00:00', '2026-12-21T08:10:00+00:00'],
          series: [
            { name: 'node-a', values: [512 * 1024 ** 2, 1024 * 1024 ** 2] },
            { name: 'node-b', values: [2048 * 1024 ** 2, 3072 * 1024 ** 2] },
          ],
        },
        valueFormat: 'bytes',
      },
      global: globalOptions,
    })
    await wrapper.vm.$nextTick()

    const option = chartOption(wrapper)
    // 最大值 3072 MiB 统一按 GB 展示，所有序列共享同一刻度。
    expect(option.series[0].data[0]).toBeCloseTo(0.5, 6)
    expect(option.series[1].data[1]).toBeCloseTo(3, 6)
    expect(option.yAxis.axisLabel.formatter(3)).toBe('3 GB')
    wrapper.unmount()
  })

  it('keeps values below 1 KB in B and preserves null gaps', async () => {
    const wrapper = mount(TrendLine, {
      props: { data: makeData([512, null]), valueFormat: 'bytes' },
      global: globalOptions,
    })
    await wrapper.vm.$nextTick()

    const option = chartOption(wrapper)
    expect(option.series[0].data).toEqual([512, null])
    expect(option.yAxis.axisLabel.formatter(512)).toBe('512 B')
    wrapper.unmount()
  })

  it('tolerates malformed series values in byte mode', async () => {
    const wrapper = mount(TrendLine, {
      props: {
        data: {
          labels: ['2026-12-21T08:00:00+00:00'],
          series: [{ name: 'broken', values: null as unknown as (number | null)[] }],
        },
        valueFormat: 'bytes',
      },
      global: globalOptions,
    })
    await wrapper.vm.$nextTick()

    const option = chartOption(wrapper)
    expect(option.series[0].data).toEqual([])
    wrapper.unmount()
  })
})
