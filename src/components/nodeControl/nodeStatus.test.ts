import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

// Vuetify 浮层定位读取 window.visualViewport，jsdom 没有，补最小实现。
if (!window.visualViewport) {
  Object.defineProperty(window, 'visualViewport', {
    writable: true,
    value: {
      width: 1024,
      height: 768,
      offsetLeft: 0,
      offsetTop: 0,
      pageLeft: 0,
      pageTop: 0,
      scale: 1,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    },
  })
}

import NodeStatus from './nodeStatus.vue'

const vuetify = createVuetify()

/** 基础信息只给状态页渲染所必需的最小字段。 */
const baseInfo = { node_name: 'node-123', node_online: true }

function mountStatus(statusData: Record<string, unknown>) {
  return mount(NodeStatus, {
    props: { status_data: statusData, base_info: baseInfo },
    global: { plugins: [vuetify], mocks: { $t: (key: string) => key } },
  })
}

/** 读加速器圆环中心的展示文案。 */
function ringText(wrapper: ReturnType<typeof mountStatus>): string {
  return wrapper.find('.accelerator .v-progress-circular').text().replace(/\s+/g, ' ').trim()
}

/**
 * 读当前挂载的 tooltip 内容。
 *
 * Vuetify 浮层把内容传送到 body；jsdom 下未挂载卸载的旧浮层可能残留，
 * 按挂载顺序取最后一个，保证断言只覆盖当前用例的内容。
 */
function currentTooltipText(): string {
  const tips = document.body.querySelectorAll('.v-tooltip')
  const last = tips[tips.length - 1]
  return last ? last.textContent ?? '' : ''
}

describe('nodeStatus accelerator', () => {
  it('shows the average of reported readings on the ring for multiple accelerators', () => {
    const wrapper = mountStatus({
      accelerators: [
        { name: 'Tesla P4', usage: 0 },
        { name: 'Tesla V100', usage: 80 },
        { name: 'Tesla V100', usage: 83 },
        { name: 'Tesla V100', usage: 81 },
        { name: 'Tesla V100', usage: 80 },
      ],
    })

    // (0 + 80 + 83 + 81 + 80) / 5 = 64.8
    expect(ringText(wrapper)).toBe('64.8 %')
    expect(wrapper.find('.accelerator .v-progress-circular').attributes('aria-valuenow')).toBe('64.8')
    // 有读数时不附带「无读数」标签。
    expect(wrapper.find('.accelerator .v-progress-circular').attributes('aria-label')).toBeUndefined()
    // 多台设备展示「均值」副标题。
    expect(wrapper.find('.accelerator .chart-subtitle').text()).toBe('node.control.status.acceleratorAverage')
  })

  it('hides the accelerator section when the node reports no accelerators', () => {
    const wrapper = mountStatus({})
    expect(wrapper.find('.accelerator').exists()).toBe(false)
  })

  it('shows the placeholder instead of a green 0% when no accelerator reports usage', async () => {
    const wrapper = mountStatus({
      accelerators: [
        { name: 'DCU', memory: { used: 1024, total: 65536 } },
        { name: 'NPU', index: 0, vendor: 'Rockchip' },
      ],
    })

    // 设备已枚举但全部未上报利用率：圆环展示占位符而不是「空载 0%」，
    // 并带「无读数」标签，避免屏幕阅读器把 aria-valuenow=0 读成空载。
    const ring = wrapper.find('.accelerator .v-progress-circular')
    expect(ringText(wrapper)).toBe('—')
    expect(wrapper.find('.accelerator').text()).not.toContain('0 %')
    expect(ring.attributes('aria-valuenow')).toBe('0')
    expect(ring.attributes('aria-label')).toBe('node.control.status.acceleratorNoReading')

    // 悬停提示里逐卡列出设备名与占位符，不出现「0%」。
    await ring.trigger('mouseenter')
    await flushPromises()
    const tipText = currentTooltipText()
    expect(tipText).toContain('DCU：—')
    expect(tipText).toContain('NPU：—')
    expect(tipText).not.toContain('0%')
    wrapper.unmount()
  })

  it('averages only the accelerators that report a reading when some are missing', async () => {
    const wrapper = mountStatus({
      accelerators: [
        { name: 'Tesla V100', usage: 80 },
        { name: 'DCU' },
        { name: 'Rockchip NPU', usage: 20 },
      ],
    })

    // 只对上报了读数的设备求平均：(80 + 20) / 2 = 50。
    expect(ringText(wrapper)).toBe('50 %')

    await wrapper.find('.accelerator .v-progress-circular').trigger('mouseenter')
    await flushPromises()
    const tipText = currentTooltipText()
    expect(tipText).toContain('Tesla V100：80%')
    expect(tipText).toContain('DCU：—')
    expect(tipText).toContain('Rockchip NPU：20%')
    wrapper.unmount()
  })
})

describe('nodeStatus cpu cores', () => {
  it('renders numeric cpu_core keys with CPU N labels', async () => {
    const wrapper = mountStatus({
      cpu_usage: 42,
      cpu_core: { '0': 10, '1': 20 },
    })

    await wrapper.find('.cpu .v-progress-circular').trigger('mouseenter')
    await flushPromises()
    const tipText = currentTooltipText()
    expect(tipText).toContain('CPU 0 : 10%')
    expect(tipText).toContain('CPU 1 : 20%')
    wrapper.unmount()
  })

  it('keeps explicit CPU labels from legacy snapshots unchanged', async () => {
    const wrapper = mountStatus({
      cpu_usage: 42,
      cpu_core: { 'CPU 0': 10, 'CPU 1': 20 },
    })

    await wrapper.find('.cpu .v-progress-circular').trigger('mouseenter')
    await flushPromises()
    const tipText = currentTooltipText()
    expect(tipText).toContain('CPU 0 : 10%')
    expect(tipText).toContain('CPU 1 : 20%')
    wrapper.unmount()
  })
})
