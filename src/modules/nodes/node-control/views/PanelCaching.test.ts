import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { KeepAlive, defineComponent, h, nextTick, ref } from 'vue'

/**
 * 这组用例直接验证切换面板时的实例生命周期，而不是只断言注册表内容。
 *
 * 缓存失效的表现是面板被销毁重建：筛选条件、滚动位置和终端会话全部丢失，
 * 且会重新发起一轮数据请求。用挂载/激活计数把这一行为钉死。
 */
describe('node workspace panel caching', () => {
  /**
   * 构造一个带组件名与生命周期计数的面板。
   *
   * @param name 组件名，用于 KeepAlive 的 include 匹配。
   * @param counters 共享计数器。
   * @returns 面板组件定义。
   */
  function createTrackedPanel(
    name: string,
    counters: { mounted: number; activated: number; deactivated: number; unmounted: number },
  ) {
    return defineComponent({
      name,
      setup() {
        counters.mounted += 1
        return () => h('div', name)
      },
      activated() {
        counters.activated += 1
      },
      deactivated() {
        counters.deactivated += 1
      },
      unmounted() {
        counters.unmounted += 1
      },
    })
  }

  it('keeps a cached panel instance alive across navigation', async () => {
    const overviewCounters = { mounted: 0, activated: 0, deactivated: 0, unmounted: 0 }
    const filesCounters = { mounted: 0, activated: 0, deactivated: 0, unmounted: 0 }
    const Overview = createTrackedPanel('CacheProbeOverview', overviewCounters)
    const Files = createTrackedPanel('CacheProbeFiles', filesCounters)

    const current = ref<'overview' | 'files'>('overview')
    const Host = defineComponent({
      setup() {
        return () => h(KeepAlive, { include: ['CacheProbeOverview', 'CacheProbeFiles'] }, {
          default: () => h(current.value === 'overview' ? Overview : Files),
        })
      },
    })

    const wrapper = mount(Host)
    await nextTick()
    expect(overviewCounters.mounted).toBe(1)

    // 切到文件再切回概览：概览实例应被停用而非销毁，回来时再激活。
    current.value = 'files'
    await nextTick()
    expect(filesCounters.mounted).toBe(1)
    expect(overviewCounters.deactivated).toBe(1)
    expect(overviewCounters.unmounted).toBe(0)

    current.value = 'overview'
    await nextTick()
    expect(overviewCounters.mounted).toBe(1)
    expect(overviewCounters.activated).toBe(2)
    expect(overviewCounters.unmounted).toBe(0)

    wrapper.unmount()
  })

  it('remounts a panel whose name is missing from the include list', async () => {
    const counters = { mounted: 0, activated: 0, deactivated: 0, unmounted: 0 }
    // 名称故意与 include 列表不一致：这正是 defineOptions 名称写错时的退化路径。
    const Mismatched = createTrackedPanel('CacheProbeWrongName', counters)

    const current = ref<'panel' | 'other'>('panel')
    const Host = defineComponent({
      setup() {
        return () => h(KeepAlive, { include: ['CacheProbePanel'] }, {
          default: () => h(current.value === 'panel' ? Mismatched : h('div', 'other')),
        })
      },
    })

    const wrapper = mount(Host)
    await nextTick()
    current.value = 'other'
    await nextTick()
    current.value = 'panel'
    await nextTick()

    // 名称不匹配导致实例被销毁重建，这就是 PanelNameParity 测试要防的回归。
    expect(counters.mounted).toBe(2)
    expect(counters.unmounted).toBe(1)

    wrapper.unmount()
  })
})
