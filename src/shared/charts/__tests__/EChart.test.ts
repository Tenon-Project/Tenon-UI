import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

/**
 * `vi.mock` 会被提升到文件顶部，工厂里引用的变量必须用 `vi.hoisted` 提前构造。
 */
const { initMock, setOptionMock, resizeMock, disposeMock, registerThemeMock, onMock, offMock, listeners } = vi.hoisted(() => ({
  /** 记录 ECharts 实例调用，用于断言生命周期行为。 */
  initMock: vi.fn(),
  setOptionMock: vi.fn(),
  resizeMock: vi.fn(),
  disposeMock: vi.fn(),
  registerThemeMock: vi.fn(),
  onMock: vi.fn(),
  offMock: vi.fn(),
  listeners: new Map<string, Set<(event: unknown) => void>>(),
}))

vi.mock('../echarts', () => ({
  echarts: {
    init: (...args: unknown[]) => {
      initMock(...args)
      return {
        setOption: setOptionMock,
        resize: resizeMock,
        dispose: disposeMock,
        on: (eventName: string, handler: (event: unknown) => void) => {
          onMock(eventName, handler)
          if (!listeners.has(eventName)) listeners.set(eventName, new Set())
          listeners.get(eventName)?.add(handler)
        },
        off: (eventName: string, handler: (event: unknown) => void) => {
          offMock(eventName, handler)
          listeners.get(eventName)?.delete(handler)
        },
      }
    },
    registerTheme: registerThemeMock,
  },
}))

import EChart from '../EChart.vue'

/**
 * 设置页面暗色状态。
 *
 * 组件在无 Vuetify 上下文时退回观察 `.v-application` 上的主题类名，
 * 这里直接切换该类名来模拟主题。
 *
 * @param dark 是否暗色。
 */
function setDomDark(dark: boolean): void {
  const application = document.querySelector('.v-application') ?? document.body.appendChild(
    Object.assign(document.createElement('div'), { className: 'v-application' }),
  )
  application.classList.toggle('v-theme--dark', dark)
  application.classList.toggle('v-theme--light', !dark)
}

/** 已挂载但尚未卸载的用例包裹，用于在断言失败时兜底清理。 */
const mountedWrappers: { unmount: () => void }[] = []

/** 挂载组件并等待首次渲染完成。 */
async function mountChart(props: Record<string, unknown> = {}) {
  const wrapper = mount(EChart, {
    props: { option: { series: [] }, ...props },
  })
  mountedWrappers.push(wrapper)
  await nextTick()
  return wrapper
}

describe('EChart lifecycle', () => {
  beforeEach(() => {
    initMock.mockClear()
    setOptionMock.mockClear()
    resizeMock.mockClear()
    disposeMock.mockClear()
    registerThemeMock.mockClear()
    onMock.mockClear()
    offMock.mockClear()
    listeners.clear()
    setDomDark(false)
  })

  afterEach(() => {
    // 断言失败会让用例提前退出，未卸载的实例会留下 MutationObserver 和
    // 挂在 body 上的容器，污染后续用例的 init 次数断言。
    mountedWrappers.splice(0).forEach(wrapper => wrapper.unmount())
    document.querySelectorAll('.v-application').forEach(node => node.remove())
  })

  it('initialises once and applies the option', async () => {
    const wrapper = await mountChart({ option: { series: [{ type: 'line' }] } })

    expect(initMock).toHaveBeenCalledTimes(1)
    expect(setOptionMock).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('binds a registered theme name when creating the instance', async () => {
    const wrapper = await mountChart()

    // 主题名必须是 theme.ts 注册过的那个：未注册时 echarts.init 会静默退回
    // 默认配色，暗色页面上就会出现深灰文字。
    expect(initMock.mock.calls[0][1]).toBe('tenon-light')
    wrapper.unmount()
  })

  it('binds the light theme when the page is light', async () => {
    const wrapper = await mountChart()

    expect(initMock.mock.calls[0][1]).toBe('tenon-light')
    wrapper.unmount()
  })

  it('binds the dark theme when the page is dark', async () => {
    setDomDark(true)
    const wrapper = await mountChart()

    expect(initMock.mock.calls[0][1]).toBe('tenon-dark')
    wrapper.unmount()
  })

  it('rebuilds the instance on a theme switch so colors are re-bound', async () => {
    const wrapper = await mountChart()
    expect(initMock).toHaveBeenCalledTimes(1)

    setDomDark(true)
    // MutationObserver 回调 + 组件重渲染各需要一个微/宏任务周期。
    await new Promise(resolve => setTimeout(resolve, 0))
    await nextTick()

    // 主题只在 init 时生效，仅重设 option 无法改变坐标轴与图例的默认配色。
    expect(initMock.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(initMock.mock.calls.at(-1)?.[1]).toBe('tenon-dark')
    expect(disposeMock).toHaveBeenCalled()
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

  it('preserves user legend selection across live option refreshes until series names change', async () => {
    const wrapper = await mountChart({
      option: {
        legend: { show: true, selected: { 'CPU 0': false } },
        series: [{ name: 'CPU', data: [10] }, { name: 'CPU 0', data: [8] }],
      },
    })

    // 模拟用户点击图例启用 CPU 0
    for (const handler of listeners.get('legendselectchanged') || []) {
      handler({ name: 'CPU 0', selected: { CPU: true, 'CPU 0': true } })
    }

    // 后续实时刷新带着默认 selected: { 'CPU 0': false } 到达，应保留用户选择
    await wrapper.setProps({
      option: {
        legend: { show: true, selected: { 'CPU 0': false } },
        series: [{ name: 'CPU', data: [10, 20] }, { name: 'CPU 0', data: [8, 16] }],
      },
    })
    await nextTick()

    const latestOption = setOptionMock.mock.calls.at(-1)?.[0] as { legend: { selected: Record<string, boolean> } }
    expect(latestOption.legend.selected).toEqual({ CPU: true, 'CPU 0': true })

    // 序列名称集合变化时重置用户图例记忆，恢复新图默认配置
    await wrapper.setProps({
      option: {
        legend: { show: true, selected: { 'GPU 0': false } },
        series: [{ name: 'GPU 0', data: [5] }],
      },
    })
    await nextTick()

    const resetOption = setOptionMock.mock.calls.at(-1)?.[0] as { legend: { selected: Record<string, boolean> } }
    expect(resetOption.legend.selected).toEqual({ 'GPU 0': false })
    wrapper.unmount()
  })

  it('does not trigger redundant resize on option data updates', async () => {
    const wrapper = await mountChart({
      option: { series: [{ name: 'CPU', data: [10] }] },
    })
    const initialResizeCalls = resizeMock.mock.calls.length

    await wrapper.setProps({
      option: { series: [{ name: 'CPU', data: [10, 20] }] },
    })
    await nextTick()
    await new Promise(resolve => setTimeout(resolve, 20))

    expect(resizeMock.mock.calls.length).toBe(initialResizeCalls)
    wrapper.unmount()
  })
})
