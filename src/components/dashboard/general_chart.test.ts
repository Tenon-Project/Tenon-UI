import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import GeneralChart from './general_chart.vue'

/** EChart 需要 Vuetify 运行环境，这里只验证交给它的 option。 */
const chartStubs = {
  EChart: { name: 'EChart', props: ['option', 'height', 'fill', 'paused', 'empty', 'emptyText'], template: '<div class="echart-stub" />' },
  'v-sheet': {
    template: '<section class="v-theme--light" style="--v-theme-primary: 47, 120, 237; --v-theme-surface: 255, 255, 255; --v-theme-error: 214, 75, 87;"><slot /></section>',
  },
}

describe('general_chart theme color resolution', () => {
  beforeEach(() => {
    document.documentElement.style.setProperty('--v-theme-primary', '47, 120, 237')
    document.documentElement.style.setProperty('--v-theme-surface', '255, 255, 255')
    document.documentElement.style.setProperty('--v-theme-error', '214, 75, 87')
  })

  afterEach(() => {
    document.documentElement.style.removeProperty('--v-theme-primary')
    document.documentElement.style.removeProperty('--v-theme-surface')
    document.documentElement.style.removeProperty('--v-theme-error')
    document.body.innerHTML = ''
  })

  it('resolves theme CSS variables into concrete series colors before building the option', () => {
    const wrapper = mount(GeneralChart, {
      attachTo: document.body,
      props: {
        paused: true,
        labels: ['06/11'],
        datasets: [{
          label: '接口请求量',
          data: [22],
          color: 'rgb(var(--v-theme-primary))',
          area: true,
        }],
      },
      global: {
        stubs: chartStubs,
      },
    })

    const series = (wrapper.vm as unknown as { option: { series: { name: string; lineStyle: { color: string } }[] } }).option.series
    expect(series).toHaveLength(1)
    expect(series[0].name).toBe('接口请求量')
    expect(series[0].lineStyle.color).toBe('rgb(47, 120, 237)')
  })

  it('maps the neutral area flag to an ECharts area style', () => {
    const wrapper = mount(GeneralChart, {
      attachTo: document.body,
      props: {
        paused: true,
        labels: ['06/11'],
        datasets: [{ label: '接口请求量', data: [22], area: true }],
      },
      global: { stubs: chartStubs },
    })

    const series = (wrapper.vm as unknown as { option: { series: { areaStyle?: unknown }[] } }).option.series
    expect(series[0].areaStyle).toBeDefined()
  })

  it('omits the area style when the series does not fill', () => {
    const wrapper = mount(GeneralChart, {
      attachTo: document.body,
      props: {
        paused: true,
        labels: ['06/11'],
        datasets: [{ label: '接口请求量', data: [22], area: false }],
      },
      global: { stubs: chartStubs },
    })

    const series = (wrapper.vm as unknown as { option: { series: { areaStyle?: unknown }[] } }).option.series
    expect(series[0].areaStyle).toBeUndefined()
  })

  it('keeps hidden series out of the legend selection', () => {
    const wrapper = mount(GeneralChart, {
      attachTo: document.body,
      props: {
        paused: true,
        labels: ['06/11'],
        datasets: [
          { label: '总量', data: [22] },
          { label: 'CPU 0', data: [11], hidden: true },
        ],
      },
      global: { stubs: chartStubs },
    })

    const legend = (wrapper.vm as unknown as { option: { legend: { selected: Record<string, boolean> } } }).option.legend
    expect(legend.selected).toEqual({ 'CPU 0': false })
  })
})
