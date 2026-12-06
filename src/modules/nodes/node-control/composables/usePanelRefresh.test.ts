import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { KeepAlive, defineComponent, h, nextTick, ref } from 'vue'

import { usePanelRefresh } from './usePanelRefresh'
import type { PanelRefreshController } from './usePanelRefresh'

/**
 * 构造一个使用 usePanelRefresh 的面板组件。
 *
 * @param refresh 重新启用时按陈旧阈值调用的刷新动作。
 * @param staleMs 陈旧阈值。
 * @returns 面板组件定义。
 */
function createPanel(refresh: () => void, staleMs: number) {
  return defineComponent({
    name: 'ProbePanel',
    setup() {
      usePanelRefresh(refresh, { staleMs })
      return () => h('div', 'panel')
    },
  })
}

/** 在 KeepAlive 内渲染面板，通过切换 show 触发 deactivate/activate。 */
function createHost(panel: ReturnType<typeof defineComponent>) {
  const show = ref(true)
  const Host = defineComponent({
    setup() {
      return () => h(KeepAlive, null, { default: () => (show.value ? h(panel) : h('div', 'other')) })
    },
  })
  return { Host, show }
}

describe('usePanelRefresh', () => {
  it('does not refresh on the first activation, which happens during initial mount', async () => {
    const refresh = vi.fn()
    const Panel = createPanel(refresh, 0)
    const { Host } = createHost(Panel)

    const wrapper = mount(Host)
    await nextTick()

    expect(refresh).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('refreshes on reactivation when the stale threshold has elapsed', async () => {
    const refresh = vi.fn()
    const Panel = createPanel(refresh, 0)
    const { Host, show } = createHost(Panel)

    const wrapper = mount(Host)
    await nextTick()

    show.value = false
    await nextTick()
    show.value = true
    await nextTick()

    expect(refresh).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('skips the refresh while the cached data is still fresh', async () => {
    const refresh = vi.fn()
    const Panel = createPanel(refresh, 60_000)
    const { Host, show } = createHost(Panel)

    const wrapper = mount(Host)
    await nextTick()

    show.value = false
    await nextTick()
    show.value = true
    await nextTick()

    expect(refresh).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('runs pause on deactivation and resume on the next activation', async () => {
    const pause = vi.fn()
    const resume = vi.fn()
    const Panel = defineComponent({
      name: 'PauseResumePanel',
      setup() {
        usePanelRefresh(() => undefined, { staleMs: 60_000, pause, resume })
        return () => h('div', 'panel')
      },
    })
    const { Host, show } = createHost(Panel)

    const wrapper = mount(Host)
    await nextTick()
    // 首次激活被跳过，因此挂载阶段不应触发 resume/pause。
    expect(resume).not.toHaveBeenCalled()
    expect(pause).not.toHaveBeenCalled()

    show.value = false
    await nextTick()
    expect(pause).toHaveBeenCalledTimes(1)

    show.value = true
    await nextTick()
    expect(resume).toHaveBeenCalledTimes(1)

    wrapper.unmount()
  })

  it('drops a pending refresh after markRefreshed is called', async () => {
    const refresh = vi.fn()
    const controller = ref<PanelRefreshController | null>(null)
    const Panel = defineComponent({
      name: 'MarkedPanel',
      setup() {
        controller.value = usePanelRefresh(refresh, { staleMs: 60_000 })
        return () => h('div', 'panel')
      },
    })
    const { Host, show } = createHost(Panel)

    const wrapper = mount(Host)
    await nextTick()
    expect(refresh).not.toHaveBeenCalled()

    // 调用方刚做过一次等价刷新（例如 props.online 变真触发的 refreshAll），
    // 紧接着的重新启用不应再重复拉取。
    controller.value?.markRefreshed()

    show.value = false
    await nextTick()
    show.value = true
    await nextTick()

    expect(refresh).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
