import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
import AlarmTrend from '../AlarmTrend.vue'

const global = {
  stubs: {
    EChart: {
      name: 'EChart',
      props: ['option', 'empty', 'emptyText', 'fill'],
      template: '<div class="chart-stub" />',
    },
  },
  mocks: { $t: (key: string) => key },
}
const t0 = '2026-12-28T13:27:00Z'
const t1 = '2026-12-28T13:28:00Z'
const t2 = '2026-12-28T13:29:21Z'
const t3 = '2026-12-28T13:29:41Z'
const history = [{ time: t0, data: 2 }, { time: t1, data: 1 }]

function chart(wrapper: ReturnType<typeof mount>) {
  return wrapper.getComponent({ name: 'EChart' }).props()
}

describe('AlarmTrend', () => {
  it('preloads complete history and current sample even when already present at mount', () => {
    const wrapper = mount(AlarmTrend, { props: { data: { time: t2, data: 0, history }, onlineCount: 1 }, global })
    const { option, empty } = chart(wrapper)
    expect(empty).toBe(false)
    expect(option.series[0].data).toEqual([2, 1, 0])
    expect(option.xAxis.data).toHaveLength(3)
    expect(option.yAxis.max).toBeGreaterThanOrEqual(2)
    wrapper.unmount()
  })

  it('does not append undefined or fake zero for missing or malformed points', async () => {
    const wrapper = mount(AlarmTrend, { props: { data: {}, onlineCount: 1 }, global })
    expect(chart(wrapper).empty).toBe(true)
    await wrapper.setProps({ data: { time: t2, data: 0, history: [{ time: 'invalid', data: 7 }, {}, { time: t0, data: null }] } })
    expect(chart(wrapper).option.series[0].data).toEqual([0])
    expect(chart(wrapper).option.xAxis.data).not.toContain(undefined)
    expect(chart(wrapper).option.xAxis.data).not.toContain('undefined')
    wrapper.unmount()
  })

  it('replaces authorized history on SSE, deduplicates the current minute and clears when scope is empty', async () => {
    const wrapper = mount(AlarmTrend, { props: { data: { time: t2, data: 0, history }, onlineCount: 1 }, global })
    await wrapper.setProps({ data: { time: t3, data: 1, history: [{ time: t1, data: 0 }, { time: t2, data: 0 }] } })
    expect(chart(wrapper).option.series[0].data).toEqual([0, 1])
    await wrapper.setProps({ data: {}, onlineCount: 0 })
    expect(chart(wrapper).empty).toBe(true)
    wrapper.unmount()
  })
})
