import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import ScreenRankBar from '../ScreenRankBar.vue'

/** EChart 依赖 canvas，这里只验证交给它的 option。 */
const chartStubs = {
  EChart: {
    name: 'EChart',
    props: ['option', 'height', 'fill', 'paused', 'empty', 'emptyText'],
    template: '<div class="echart-stub" />',
  },
}

/** 模板通过 $t 取空态文案，测试里给一个最小替身。 */
const globalOptions = {
  stubs: chartStubs,
  mocks: { $t: (key: string) => key },
}

/** 构造一组节点排行数据。 */
function makeItems(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    name: `node-${index}`,
    data: (count - index) * 10,
  }))
}

/**
 * 读取组件计算出的 y 轴类目数量。
 *
 * @param wrapper 挂载后的组件。
 * @returns 实际参与绘制的类目数。
 */
function drawnCategoryCount(wrapper: ReturnType<typeof mount>): number {
  const option = (wrapper.vm as unknown as { option: { yAxis: { data: string[] } } }).option
  return option.yAxis.data.length
}

describe('ScreenRankBar', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('orders the ranking from the largest value at the top', async () => {
    const wrapper = mount(ScreenRankBar, {
      props: { data: [{ name: 'small', data: 5 }, { name: 'big', data: 90 }] },
      global: globalOptions,
    })
    await nextTick()

    const option = (wrapper.vm as unknown as { option: { yAxis: { data: string[] } } }).option
    // 横向条形 y 轴自下而上，所以最大的在最末。
    expect(option.yAxis.data).toEqual(['small', 'big'])
    wrapper.unmount()
  })

  it('drops non-numeric entries instead of plotting them as gaps', async () => {
    const wrapper = mount(ScreenRankBar, {
      props: {
        data: [
          { name: 'ok', data: 30 },
          { name: 'broken', data: Number.NaN },
        ],
      },
      global: globalOptions,
    })
    await nextTick()

    expect(drawnCategoryCount(wrapper)).toBe(1)
    wrapper.unmount()
  })

  it('keeps only the largest entries when the dataset exceeds the hard limit', async () => {
    const wrapper = mount(ScreenRankBar, {
      props: { data: makeItems(20), limit: 5 },
      global: globalOptions,
    })
    await nextTick()

    expect(drawnCategoryCount(wrapper)).toBe(5)
    wrapper.unmount()
  })

  it('renders the empty state when there is no data', async () => {
    const wrapper = mount(ScreenRankBar, {
      props: { data: [] },
      global: globalOptions,
    })
    await nextTick()

    const chart = wrapper.getComponent({ name: 'EChart' })
    expect(chart.props('empty')).toBe(true)
    wrapper.unmount()
  })

  it('never draws more rows than the container height can fit', async () => {
    // 模拟只有 3 行高的面板：条目数应被压到 3 条以内，而不是挤成一条线。
    const originalObserver = globalThis.ResizeObserver
    class FakeObserver {
      private readonly callback: ResizeObserverCallback
      constructor(callback: ResizeObserverCallback) {
        this.callback = callback
      }
      observe(): void {
        this.callback([{ contentRect: { height: 66 } } as ResizeObserverEntry], this as never)
      }
      disconnect(): void {}
      unobserve(): void {}
    }
    globalThis.ResizeObserver = FakeObserver as never

    const wrapper = mount(ScreenRankBar, {
      props: { data: makeItems(10), limit: 8 },
      global: globalOptions,
    })
    await nextTick()
    await nextTick()

    expect(drawnCategoryCount(wrapper)).toBe(3)
    wrapper.unmount()
    globalThis.ResizeObserver = originalObserver
  })

  it('formats bar values with the configured unit', async () => {
    const wrapper = mount(ScreenRankBar, {
      props: { data: [{ name: 'a', data: 56.78 }], unit: '%' },
      global: globalOptions,
    })
    await nextTick()

    const option = (wrapper.vm as unknown as { option: { xAxis: { axisLabel: { formatter: (value: number) => string } } } }).option
    expect(option.xAxis.axisLabel.formatter(56.78)).toBe('56.8%')
    wrapper.unmount()
  })
})
