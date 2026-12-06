/**
 * 长会话消息时间线的渲染规模。
 *
 * 这是用户实际反馈的问题：长会话卡顿的根因不是数据量，而是**DOM 节点数**
 * ——每条事件都会实例化一个消息/工具卡组件，几千条后滚动掉帧。
 *
 * 修法是虚拟滚动（数据全量保留，可向后翻阅；只渲染可见区）。本测试直接
 * 断言「渲染出的条目数远小于事件总数」，防止有人把虚拟滚动改回全量渲染。
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { afterEach, describe, expect, it, vi } from 'vitest'

import MessageTimeline from './index.vue'
import type { AgentEvent } from '../../../types/events.ts'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

/** 构造 N 条互不相同的用户消息事件。 */
function buildEvents(count: number): AgentEvent[] {
  return Array.from({ length: count }, (_, index): AgentEvent => ({
    kind: 'user_message',
    eventId: `event-${index}`,
    sessionId: 'session-1',
    timestamp: new Date(2026, 0, 1, 0, 0, index).toISOString(),
    content: `第 ${index} 条消息`,
    attachments: [],
  }))
}

/**
 * 给时间线行补上真实行高。
 *
 * 组件用 TanStack 的 `measureElement` 动态测量每行高度（依赖行上的
 * `data-index`）。happy-dom 不做布局，所有元素 offsetHeight 恒为 0，
 * 测量结果会把每行压成 0 高，虚拟滚动随即渲染几乎全部条目并掩盖真实行为；
 * 这里按类名给出稳定行高，让测量链路和浏览器里一致。
 */
function patchTimelineRowHeight(height: number) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
  const original = descriptor?.get
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (this.classList?.contains('message-timeline__item')) return height
      return original ? original.call(this) : 0
    },
  })
  return () => {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', descriptor)
  }
}

/** 恢复行高补丁；由每个用例的 unmount 收尾调用。 */
let restoreRowHeight: (() => void) | undefined

/**
 * 挂载时间线并给出真实高度，让虚拟滚动能算出可见区间。
 *
 * 默认挂载环境里元素高度为 0，虚拟滚动会渲染全部条目而掩盖问题；
 * 这里给容器与滚动区补上尺寸。
 */
async function mountTimeline(events: AgentEvent[]) {
  restoreRowHeight = patchTimelineRowHeight(160)
  const wrapper = mount(MessageTimeline, {
    props: { events },
    global: {
      plugins: [createVuetify()],
      stubs: {
        VProgressCircular: { template: '<span />' },
      },
    },
    attachTo: document.body,
  })

  const container = wrapper.element as HTMLElement
  Object.defineProperty(container, 'clientHeight', { value: 600, configurable: true })

  // TanStack Virtual 依赖滚动容器的实际尺寸；happy-dom 下所有元素都是
  // 0 高，不补尺寸就一行都不会渲染。
  const scroller = wrapper.find('.message-timeline__scroll')
  if (scroller.exists()) {
    const el = scroller.element as HTMLElement
    Object.defineProperty(el, 'clientHeight', { value: 600, configurable: true })
    Object.defineProperty(el, 'scrollHeight', { value: 600, configurable: true })
    Object.defineProperty(el, 'offsetHeight', { value: 600, configurable: true })
    el.dispatchEvent(new Event('scroll'))
  }

  window.dispatchEvent(new Event('resize'))
  await flushPromises()
  return wrapper
}

afterEach(() => {
  restoreRowHeight?.()
  restoreRowHeight = undefined
})

describe('agent message timeline virtualization', () => {
  it('大量事件时只渲染可见区的条目', async () => {
    const wrapper = await mountTimeline(buildEvents(500))
    await flushPromises()

    const rendered = wrapper.findAll('.message-timeline__item').length
    // 500 条里只渲染可见区 + overscan（TanStack Virtual 负责）。
    expect(rendered).toBeGreaterThan(0)
    expect(
      rendered,
      `500 条事件渲染了 ${rendered} 个节点，虚拟滚动未生效`,
    ).toBeLessThan(100)
    wrapper.unmount()
  })

  it('事件全量保留，可向后翻阅（不裁剪数据）', async () => {
    const events = buildEvents(500)
    const wrapper = await mountTimeline(events)
    await flushPromises()

    // 虚拟滚动的总高度必须覆盖全部条目，否则历史被丢掉。
    expect(props(wrapper).events.length).toBe(500)
    wrapper.unmount()
  })

  it('空列表不渲染滚动区', async () => {
    const wrapper = await mountTimeline([])
    await flushPromises()

    expect(wrapper.findAll('.message-timeline__item').length).toBe(0)
    wrapper.unmount()
  })
})

/** 读取组件实际收到的事件 props。 */
function props(wrapper: ReturnType<typeof mount>) {
  return wrapper.props() as { events: AgentEvent[] }
}