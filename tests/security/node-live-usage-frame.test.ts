/**
 * 节点实时用量帧的前端边界。
 *
 * 状态页的实时数值来自 Go 网关经一次性票据 WS 推送的 `node:update_usage_data`
 * 帧。帧数据在到达 UI 状态前必须通过形状校验：任意非快照载荷不得写入状态页，
 * 空 REST 补读不得回退实时读数。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

const mocks = vi.hoisted(() => {
  const handlers: Record<string, (data: unknown) => void> = {}
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
    refreshOverview: vi.fn((): Promise<void> => Promise.resolve()),
    subscribe: vi.fn((action: string, handler: (data: unknown) => void) => {
      handlers[action] = handler
      return vi.fn(() => {
        delete handlers[action]
      })
    }),
    subscribeConnection: vi.fn(() => vi.fn()),
    handlers,
  }
})

vi.mock('@/modules/nodes/node-control/api/NodeControlClient', () => ({
  NodeControlClient: class MockNodeControlClient {
    connect = (nodeUuid: string) => mocks.connect(nodeUuid)
    disconnect = () => mocks.disconnect()
    refreshOverview = () => mocks.refreshOverview()
    subscribe = (action: string, handler: (data: unknown) => void) => mocks.subscribe(action, handler)
    subscribeConnection = (handler: unknown) => mocks.subscribeConnection(handler)
  },
}))

import { useNodeControl } from '@/modules/nodes/node-control/composables/useNodeControl'

const Host = defineComponent({
  setup() {
    const nodeUuid = ref('node-live')
    return { nodeUuid, ...useNodeControl(nodeUuid) }
  },
  template: '<div />',
})

beforeEach(() => {
  mocks.connect.mockClear()
  mocks.disconnect.mockClear()
  mocks.refreshOverview.mockClear()
  Object.keys(mocks.handlers).forEach((key) => {
    delete mocks.handlers[key]
  })
})

describe('节点实时用量帧边界', () => {
  it('拒绝不携带用量快照字段的帧写入状态页', async () => {
    const wrapper = mount(Host)
    await nextTick()

    const initial = { cpu_usage: 1, timestamp: '2026-12-20 10:00:00' }
    mocks.handlers.init({
      base_info: { node_uuid: 'node-live', node_name: 'node-live', node_online: true, node_system_info: { hostname: 'h' } },
      usage: initial,
    })
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(initial)

    // 非快照形状：无关事件载荷、嵌套载荷、数组、字符串、空值，一律不得写入。
    const hostileFrames = [
      { node_online: true },
      { timestamp: '2026-12-20T07:00:30.123456789Z' },
      { action: 'node:online', data: { cpu_usage: 99 } },
      { 'cpu-usage': 50 },
      ['cpu_usage', 50],
      'cpu_usage',
      42,
      null,
      undefined,
    ]
    for (const frame of hostileFrames) {
      mocks.handlers['node:update_usage_data'](frame)
      await nextTick()
      expect(wrapper.vm.usageData, `帧 ${JSON.stringify(frame)} 不应写入状态`).toEqual(initial)
    }

    wrapper.unmount()
  })

  it('带已知快照字段的帧按原样进入状态页', async () => {
    const wrapper = mount(Host)
    await nextTick()
    mocks.handlers.init({
      base_info: { node_uuid: 'node-live', node_name: 'node-live', node_online: true, node_system_info: { hostname: 'h' } },
      usage: { cpu_usage: 1 },
    })
    await nextTick()

    const frame = {
      timestamp: '2026-12-20 10:00:05',
      cpu_usage: 8,
      accelerators: [
        { name: 'Tesla P4', usage: 0 },
        { name: 'Tesla V100', usage: 80 },
      ],
    }
    mocks.handlers['node:update_usage_data'](frame)
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(frame)

    wrapper.unmount()
  })

  it('空快照的 REST 补读不得回退实时帧的读数', async () => {
    const wrapper = mount(Host)
    await nextTick()
    mocks.handlers.init({
      base_info: { node_uuid: 'node-live', node_name: 'node-live', node_online: true, node_system_info: { hostname: 'h' } },
      usage: { cpu_usage: 1 },
    })
    const liveFrame = { cpu_usage: 9, timestamp: '2026-12-20 10:00:10' }
    mocks.handlers['node:update_usage_data'](liveFrame)
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(liveFrame)

    // 补读发起时节点尚无遥测、返回空快照：保留实时值。
    mocks.handlers['overview:refresh']({
      base_info: { node_uuid: 'node-live', node_name: 'node-live', node_online: true, node_system_info: { hostname: 'h' } },
      usage: null,
    })
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(liveFrame)

    wrapper.unmount()
  })
})
