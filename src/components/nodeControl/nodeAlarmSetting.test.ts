import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  getNodeDisksApi: vi.fn(),
  getNodeAlarmApi: vi.fn(),
  updateNodeAlarmApi: vi.fn(),
  showApiSuccess: vi.fn(),
  showWarning: vi.fn(),
}))

vi.mock('@/shared/api/node_manager', () => ({
  getNodeDisksApi: (...args: any[]) => mocks.getNodeDisksApi(...args),
  getNodeAlarmApi: (...args: any[]) => mocks.getNodeAlarmApi(...args),
  updateNodeAlarmApi: (...args: any[]) => mocks.updateNodeAlarmApi(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: (...args: any[]) => mocks.showApiSuccess(...args),
    showWarning: (...args: any[]) => mocks.showWarning(...args),
  },
}))

// 组件模板走 $t、脚本里的提示走 useI18n().t，两者用同一张映射表，
// 保证断言的是同一个键。
const TRANSLATIONS: Record<string, string> = {
  'node.control.alarm.fields.enableNode': '启用节点告警',
  'node.control.alarm.fields.delaySeconds': '告警延迟时间（秒）',
  'node.control.alarm.fields.intervalSeconds': '告警间隔时间（秒）',
  'node.control.alarm.fields.enable': '启用',
  'node.control.alarm.fields.thresholdPercent': '告警阈值(百分比)',
  'node.control.alarm.fields.networkSendThreshold': '发送数据告警阈值(bytes/s)',
  'node.control.alarm.fields.networkReceiveThreshold': '接收数据告警阈值(bytes/s)',
  'node.control.alarm.fields.diskColumn': '磁盘',
  'node.control.alarm.fields.diskDevice': '磁盘设备',
  'node.control.alarm.fields.threshold': '阈值',
  'node.control.alarm.fields.value': '数值',
  'node.control.alarm.fields.unit': '单位',
  'node.control.alarm.actions.addRule': '添加规则',
  'node.control.alarm.actions.deleteRule': '删除规则',
  'node.control.alarm.sections.thresholds': '总开关与节奏',
  'node.control.alarm.sections.metrics': '资源阈值',
  'node.control.alarm.sections.diskRules': '磁盘规则',
  'node.control.alarm.status.enabled': '节点告警已开启',
  'node.control.alarm.status.disabled': '节点告警已关闭',
  'node.control.alarm.metrics.cpu': 'CPU',
  'node.control.alarm.metrics.memory': '内存',
  'node.control.alarm.metrics.network': '网络',
  'node.control.alarm.metrics.sendThreshold': '发送阈值',
  'node.control.alarm.metrics.receiveThreshold': '接收阈值',
  'node.control.alarm.empty.noDisks': '当前节点还没有上报磁盘列表',
  'common.actions.save': '保存',
}

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => TRANSLATIONS[key] || key }),
}))

import NodeAlarmSetting from './nodeAlarmSetting.vue'

const stubs = {
  'v-card': { template: '<section><slot /></section>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-btn': { template: '<button v-bind="$attrs" @click="$emit(\'click\')"><slot /></button>' },
  'v-switch': { template: '<div><slot /></div>' },
  'v-text-field': { template: '<div><slot /></div>' },
  'v-select': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-icon': { template: '<i><slot /></i>' },
  'v-alert': { template: '<div><slot /></div>' },
  'v-skeleton-loader': { template: '<div data-testid="skeleton-stub" />' },
}

describe('nodeAlarmSetting', () => {
  beforeEach(() => {
    mocks.getNodeDisksApi.mockResolvedValue({ data: { disk_partition: ['/dev/sda'] } })
    mocks.getNodeAlarmApi.mockResolvedValue({
      data: {
        enable: true,
        delay_seconds: 360,
        interval: 60,
        cpu: { enable: true, threshold: 80 },
        memory: { enable: true, threshold: 80 },
        network: {
          enable: true,
          send_threshold: 6000000,
          send_threshold_unit: 'B/s',
          receive_threshold: 6000000,
          receive_threshold_unit: 'B/s',
        },
        disk: [{ device: '/dev/sda', threshold: 70 }],
      },
    })
    mocks.updateNodeAlarmApi.mockResolvedValue({ data: { status: 1 } })
    mocks.showApiSuccess.mockReset()
    mocks.showWarning.mockReset()
    mocks.getNodeDisksApi.mockClear()
    mocks.getNodeAlarmApi.mockClear()
    mocks.updateNodeAlarmApi.mockClear()
  })

  it('renders a structured card layout and saves alarm settings', async () => {
    const wrapper = mount(NodeAlarmSetting, {
      props: { node_uuid: 'node-123' },
      global: {
        mocks: {
          $t: (key: string) => TRANSLATIONS[key] || key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    const text = wrapper.text()
    // 顶部重复状态芯片与重复保存按钮已移除，由总开关与底部单一操作条承担。
    expect(text).not.toContain('节点告警已开启')
    expect(text).not.toContain('节点告警已关闭')
    expect(text).toContain('总开关与节奏')
    expect(text).toContain('资源阈值')
    expect(text).toContain('磁盘规则')
    expect(text).toContain('添加规则')
    expect(text).toContain('保存')

    const saveButtons = wrapper.findAll('button').filter((btn) => btn.text().trim() === '保存')
    expect(saveButtons).toHaveLength(1)

    const vm = wrapper.vm as any
    vm.settings.interval = 90
    await nextTick()

    await wrapper.find('[data-testid="alarm-footer-save-btn"]').trigger('click')

    expect(mocks.updateNodeAlarmApi).toHaveBeenCalledWith('node-123', expect.objectContaining({
      setting: expect.objectContaining({
        enable: true,
        interval: 90,
        network: expect.objectContaining({
          send_threshold_unit: 'B/s',
          receive_threshold_unit: 'B/s',
        }),
      }),
    }))
    expect(mocks.showApiSuccess).toHaveBeenCalled()
  })

  it('rescales network threshold values when the unit changes', async () => {
    const wrapper = mount(NodeAlarmSetting, {
      props: { node_uuid: 'node-123' },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    const vm = wrapper.vm as any
    vm.settings.network.send_threshold = 1024
    vm.settings.network.send_threshold_unit = 'B/s'
    vm.update_network_unit('send_threshold', 'send_threshold_unit', 'KiB/s')

    expect(vm.settings.network.send_threshold).toBe(1)
    expect(vm.settings.network.send_threshold_unit).toBe('KiB/s')
  })

  it('shows an empty state when no disk partitions are available', async () => {
    mocks.getNodeDisksApi.mockResolvedValue({ data: { disk_partition: [] } })

    const wrapper = mount(NodeAlarmSetting, {
      props: { node_uuid: 'node-123' },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.text()).toContain('node.control.alarm.empty.noDisks')
    expect(wrapper.find('button[disabled]').exists()).toBe(true)
  })

  it('dims and disables sections when alarmEnabled is false, and supports unsaved badge + reset', async () => {
    const wrapper = mount(NodeAlarmSetting, {
      props: { node_uuid: 'node-123' },
      global: {
        mocks: {
          $t: (key: string) => TRANSLATIONS[key] || key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.find('[data-testid="alarm-unsaved-badge"]').exists()).toBe(false)

    const vm = wrapper.vm as any
    vm.settings.enable = false
    vm.settings.delay_seconds = 999
    await nextTick()

    expect(wrapper.findAll('.alarm-section--dimmed')).toHaveLength(3)
    expect(wrapper.find('[data-testid="alarm-unsaved-badge"]').exists()).toBe(true)

    await wrapper.find('[data-testid="alarm-reset-btn"]').trigger('click')
    await nextTick()

    expect(vm.settings.enable).toBe(true)
    expect(vm.settings.delay_seconds).toBe(360)
    expect(wrapper.find('[data-testid="alarm-unsaved-badge"]').exists()).toBe(false)
  })
})
