import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

/** 记录 ECharts 实例调用，用于断言生命周期行为。 */
const initMock = vi.fn()
const setOptionMock = vi.fn()
const resizeMock = vi.fn()
const disposeMock = vi.fn()

vi.mock('../echarts', () => ({
  echarts: {
    init: (...args: unknown[]) => {
      initMock(...args)
      return {
        setOption: setOptionMock,
        resize: resizeMock,
        dispose: disposeMock,
      }
    },
  },
}))

import EChart from '../EChart.vue'

/** 挂载组件并等待首次渲染完成。 */
async function mountChart(props: Record<string, unknown> = {}) {
  const wrapper = mount(EChart, {
    props: { option: { series: [] }, ...props },
  })
  await nextTick()
  return wrapper
}

describe('EChart lifecycle', () => {
  beforeEach(() => {
    initMock.mockClear()
    setOptionMock.mockClear()
    resizeMock.mockClear()
    disposeMock.mockClear()
  })

  it('initialises once and applies the option', async () => {
    const wrapper = await mountChart({ option: { series: [{ type: 'line' }] } })

    expect(initMock).toHaveBeenCalledTimes(1)
    expect(setOptionMock).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('replaces rather than merges the option on first render', async () => {
    const wrapper = await mountChart()

    expect(setOptionMock.mock.calls[0][1]).toMatchObject({ notMerge: true })
    wrapper.unmount()
  })

  it('resizes after the first render so the canvas matches the container', async () => {
    const wrapper = await mountChart()

    expect(resizeMock).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('disposes the instance on unmount', async () => {
    const wrapper = await mountChart()
    wrapper.unmount()

    expect(disposeMock).toHaveBeenCalledTimes(1)
  })

  it('skips rendering and never initialises while empty', async () => {
    const wrapper = await mountChart({ empty: true })

    expect(initMock).not.toHaveBeenCalled()
    expect(wrapper.find('.echart__empty').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows the supplied empty text instead of a blank canvas', async () => {
    const wrapper = await mountChart({ empty: true, emptyText: '暂无数据' })

    expect(wrapper.get('.echart__empty').text()).toBe('暂无数据')
    wrapper.unmount()
  })

  it('does not treat a loading state as empty', async () => {
    const wrapper = await mountChart({ empty: true, loading: true })

    expect(wrapper.find('.echart__empty').exists()).toBe(false)
    wrapper.unmount()
  })

  it('defers option updates while paused', async () => {
    const wrapper = await mountChart({ paused: true })
    const initialCalls = setOptionMock.mock.calls.length

    await wrapper.setProps({ option: { series: [{ type: 'bar' }] } })
    await nextTick()

    expect(setOptionMock.mock.calls.length).toBe(initialCalls)
    wrapper.unmount()
  })

  it('applies the pending update once unpaused', async () => {
    const wrapper = await mountChart({ paused: true })
    await wrapper.setProps({ option: { series: [{ type: 'bar' }] } })
    await nextTick()

    const callsWhilePaused = setOptionMock.mock.calls.length
    await wrapper.setProps({ paused: false })
    await nextTick()

    expect(setOptionMock.mock.calls.length).toBeGreaterThan(callsWhilePaused)
    wrapper.unmount()
  })

  it('ignores a malformed option instead of crashing the page', async () => {
    const wrapper = await mountChart()
    setOptionMock.mockImplementationOnce(() => {
      throw new Error('bad option')
    })

    await wrapper.setProps({ option: { series: [{ type: 'unknown' }] } })
    await nextTick()

    expect(wrapper.exists()).toBe(true)
    wrapper.unmount()
  })

  it('renders nothing when the environment cannot create a canvas', async () => {
    initMock.mockImplementationOnce(() => {
      throw new Error('canvas unavailable')
    })
    const wrapper = await mountChart()

    expect(wrapper.exists()).toBe(true)
    expect(setOptionMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('applies the fixed pixel height when not filling the parent', async () => {
    const wrapper = await mountChart({ height: 220 })
    const style = (wrapper.get('.echart').element as HTMLElement).style.height

    expect(style).toBe('220px')
    wrapper.unmount()
  })

  it('uses full height when filling the parent', async () => {
    const wrapper = await mountChart({ fill: true })
    const style = (wrapper.get('.echart').element as HTMLElement).style.height

    expect(style).toBe('100%')
    wrapper.unmount()
  })
})
