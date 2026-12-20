import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

const mocks = vi.hoisted(() => {
  const handlers: Record<string, (data: unknown) => void> = {}
  const connectionHandlers = new Set<(snapshot: { status: string; nodeUuid: string; reconnectAttempt: number; error: string | null }) => void>()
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
    subscribeConnection: vi.fn((handler: (snapshot: { status: string; nodeUuid: string; reconnectAttempt: number; error: string | null }) => void) => {
      connectionHandlers.add(handler)
      handler({ status: 'idle', nodeUuid: '', reconnectAttempt: 0, error: null })
      return vi.fn(() => connectionHandlers.delete(handler))
    }),
    handlers,
    connectionHandlers,
  }
})

vi.mock('../api/NodeControlClient', () => ({
  NodeControlClient: class MockNodeControlClient {
    connect = (nodeUuid: string) => mocks.connect(nodeUuid)
    disconnect = () => mocks.disconnect()
    refreshOverview = () => mocks.refreshOverview()
    subscribe = (action: string, handler: (data: unknown) => void) =>
      mocks.subscribe(action, handler)
    subscribeConnection = (handler: (snapshot: { status: string; nodeUuid: string; reconnectAttempt: number; error: string | null }) => void) =>
      mocks.subscribeConnection(handler)
  },
}))

import { OVERVIEW_REFRESH_MIN_INTERVAL_MS, useNodeControl } from './useNodeControl'

/** 概览里还没有节点基础信息时的真实响应形状：base_info 是对象，系统信息与用量为空。 */
const unreportedBaseInfo = { node_uuid: 'node-123', node_name: 'node-123', node_online: false, node_system_info: null }

// 补读有最小间隔，用可控时钟验证“间隔内的帧不触发、间隔后的帧才触发”。
let now = 0
vi.spyOn(Date, 'now').mockImplementation(() => now)

const Host = defineComponent({
  setup() {
    return useNodeControl('node-123')
  },
  template: '<div />',
})

const ReactiveHost = defineComponent({
  setup() {
    const nodeUuid = ref('node-a')
    return {
      nodeUuid,
      ...useNodeControl(nodeUuid),
    }
  },
  template: '<div />',
})

const EmptyTargetHost = defineComponent({
  setup() {
    const nodeUuid = ref('')
    return {
      nodeUuid,
      ...useNodeControl(nodeUuid),
    }
  },
  template: '<div />',
})

describe('useNodeControl', () => {
  beforeEach(() => {
    now = 0
    mocks.connect.mockClear()
    mocks.disconnect.mockClear()
    mocks.refreshOverview.mockClear()
    mocks.subscribe.mockClear()
    mocks.subscribeConnection.mockClear()
    Object.keys(mocks.handlers).forEach((key) => {
      delete mocks.handlers[key]
    })
    mocks.connectionHandlers.clear()
  })

  it('accepts the backend init message and tracks node online state', async () => {
    const wrapper = mount(Host)

    await nextTick()

    expect(mocks.connect).toHaveBeenCalledWith('node-123')

    const baseInfo = {
      node_uuid: 'node-123',
      node_name: 'node-123',
      node_online: true,
      node_description: 'test node',
      node_group_id: 12,
      node_group: 'default',
      node_tags: ['tag-a'],
      node_system_info: {
        hostname: 'localhost',
        system_type: 'Linux',
        system_version: '6.6',
        system_build_version: 'build-1',
        system_boot_time: '2026-05-25 00:00:00',
        cpu_architecture: 'x86_64',
        memory_total: 16384,
        swap_total: 2048,
        core_count: 4,
        processor_count: 8,
      },
    }

    mocks.handlers.init({
      base_info: baseInfo,
      usage: { cpu: 12, memory: 34 },
    })
    await nextTick()

    expect(wrapper.vm.connected).toBe(true)
    expect(wrapper.vm.online).toBe(true)
    expect(wrapper.vm.baseInfo).toEqual(baseInfo)
    expect(wrapper.vm.usageData).toEqual({ cpu: 12, memory: 34 })

    mocks.handlers['node:offline']({
      node_uuid: 'node-123',
      node_name: 'node-123',
      node_online: false,
    })
    await nextTick()

    expect(wrapper.vm.online).toBe(false)
    expect(wrapper.vm.baseInfo).toEqual({
      ...baseInfo,
      node_online: false,
    })

    mocks.handlers['node:online']({
      node_uuid: 'node-123',
      node_name: 'node-123',
      node_online: true,
    })
    await nextTick()

    expect(wrapper.vm.online).toBe(true)
    expect(wrapper.vm.baseInfo).toEqual(baseInfo)

    mocks.handlers['node:system_operation_status']({ status: 'executing' })
    mocks.handlers['node:system_management_status']({ status: 'succeeded' })
    await nextTick()
    expect(wrapper.vm.systemOperationEvent).toEqual({ status: 'executing' })
    expect(wrapper.vm.systemManagementEvent).toEqual({ status: 'succeeded' })

    wrapper.unmount()
    expect(mocks.disconnect).toHaveBeenCalled()
  })

  it('falls back to event names for legacy empty node online/offline payloads', async () => {
    const wrapper = mount(Host)

    await nextTick()

    mocks.handlers['node:online'](undefined)
    await nextTick()
    expect(wrapper.vm.online).toBe(true)

    mocks.handlers['node:offline'](undefined)
    await nextTick()
    expect(wrapper.vm.online).toBe(false)

    wrapper.unmount()
  })

  it('reloads the overview when a node comes online before its system info was reported', async () => {
    const wrapper = mount(Host)
    await nextTick()
    expect(mocks.refreshOverview).not.toHaveBeenCalled()

    // 未上报过的节点上线：页面手里的概览没有系统信息也没有用量，补读一次把状态页填满。
    mocks.handlers.init({ base_info: unreportedBaseInfo, usage: null })
    mocks.handlers['node:online']({ node_uuid: 'node-123', node_online: true })
    await nextTick()
    expect(wrapper.vm.online).toBe(true)
    expect(mocks.refreshOverview).toHaveBeenCalledTimes(1)

    wrapper.unmount()
  })

  it('does not reload the overview when a node with complete info comes back online', async () => {
    const wrapper = mount(Host)
    await nextTick()
    mocks.handlers.init({
      base_info: { node_uuid: 'node-123', node_name: 'node-123', node_online: false, node_system_info: { hostname: 'gpu-server' } },
      usage: { cpu: 12 },
    })
    mocks.handlers['node:online']({ node_uuid: 'node-123', node_online: true })
    mocks.handlers['node:update_usage_data']({ cpu: 13 })
    await nextTick()
    expect(mocks.refreshOverview).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('fills node info and usage from the refreshed overview while keeping the online state from events', async () => {
    const wrapper = mount(Host)
    await nextTick()
    mocks.handlers.init({ base_info: unreportedBaseInfo, usage: null })
    mocks.handlers['node:online']({ node_uuid: 'node-123', node_online: true })

    // 补读到的快照取自上线之前、仍标着离线：在线状态以事件为准，不能被快照翻回去。
    mocks.handlers['overview:refresh']({
      base_info: {
        node_uuid: 'node-123',
        node_name: 'node-123',
        node_online: false,
        node_system_info: { hostname: 'gpu-server' },
      },
      usage: { cpu: 12 },
    })
    await nextTick()
    expect(wrapper.vm.online).toBe(true)
    expect(wrapper.vm.baseInfo).toEqual({
      node_uuid: 'node-123',
      node_name: 'node-123',
      node_online: true,
      node_system_info: { hostname: 'gpu-server' },
    })
    expect(wrapper.vm.usageData).toEqual({ cpu: 12 })

    // 信息齐了之后的用量帧不再触发补读。
    now += OVERVIEW_REFRESH_MIN_INTERVAL_MS
    mocks.handlers['node:update_usage_data']({ cpu: 13 })
    await nextTick()
    expect(mocks.refreshOverview).toHaveBeenCalledTimes(1)

    wrapper.unmount()
  })

  it('reloads on later usage frames while node info is still missing, one request at a time', async () => {
    let finishRefresh: () => void = () => {}
    mocks.refreshOverview.mockReturnValueOnce(new Promise<void>((resolve) => {
      finishRefresh = resolve
    }))
    const wrapper = mount(Host)
    await nextTick()
    mocks.handlers.init({ base_info: unreportedBaseInfo, usage: null })
    mocks.handlers['node:online']({ node_uuid: 'node-123', node_online: true })
    await nextTick()
    expect(mocks.refreshOverview).toHaveBeenCalledTimes(1)

    // 上一次补读还没回来时又来了用量帧：不叠加请求。
    now += OVERVIEW_REFRESH_MIN_INTERVAL_MS - 500
    mocks.handlers['node:update_usage_data']({ cpu: 1 })
    await nextTick()
    expect(mocks.refreshOverview).toHaveBeenCalledTimes(1)

    // 基础信息在握手之后才上报：这次补读回来时仍然没有，间隔内先不重读。
    finishRefresh()
    await Promise.resolve()
    mocks.handlers['overview:refresh']({ base_info: unreportedBaseInfo, usage: { cpu: 1 } })
    mocks.handlers['node:update_usage_data']({ cpu: 2 })
    await nextTick()
    expect(mocks.refreshOverview).toHaveBeenCalledTimes(1)

    // 间隔过后下一帧用量到达再读一次。
    now += OVERVIEW_REFRESH_MIN_INTERVAL_MS
    mocks.handlers['node:update_usage_data']({ cpu: 3 })
    await nextTick()
    expect(mocks.refreshOverview).toHaveBeenCalledTimes(2)

    // 节点离线后不再补读。
    mocks.handlers['node:offline']({ node_uuid: 'node-123', node_online: false })
    now += OVERVIEW_REFRESH_MIN_INTERVAL_MS
    mocks.handlers['node:update_usage_data']({ cpu: 4 })
    await nextTick()
    expect(wrapper.vm.online).toBe(false)
    expect(mocks.refreshOverview).toHaveBeenCalledTimes(2)

    wrapper.unmount()
  })

  it('applies real-time usage frames so the status card tracks node telemetry', async () => {
    const wrapper = mount(Host)
    await nextTick()

    // 建连时的 REST 概览是那一刻的快照（GPU 空闲）
    mocks.handlers.init({
      base_info: { node_uuid: 'node-123', node_name: 'node-123', node_online: true, node_system_info: { hostname: 'gpu-server' } },
      usage: { cpu_usage: 1, accelerators: [{ name: 'V100', usage: 0 }] },
    })
    await nextTick()
    expect(wrapper.vm.usageData).toEqual({ cpu_usage: 1, accelerators: [{ name: 'V100', usage: 0 }] })

    // 任务开始后的实时帧到达：状态页必须跟随刷新，而不是冻结在页面加载时的值。
    const liveFrame = {
      timestamp: '2026-12-20 10:00:05',
      cpu_usage: 8,
      accelerators: [{ name: 'V100', usage: 80 }],
    }
    mocks.handlers['node:update_usage_data'](liveFrame)
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(liveFrame)
    // 概览已完整时实时帧不触发 REST 补读。
    expect(mocks.refreshOverview).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('ignores real-time frames that do not carry a usage snapshot shape', async () => {
    const wrapper = mount(Host)
    await nextTick()
    mocks.handlers.init({
      base_info: { node_uuid: 'node-123', node_name: 'node-123', node_online: true, node_system_info: { hostname: 'gpu-server' } },
      usage: { cpu_usage: 1 },
    })
    await nextTick()

    // 其它形状的事件载荷不能写入状态页，保留已有读数；
    // 仅含 timestamp 的帧同样不是快照（timestamp 不构成采集证据）。
    mocks.handlers['node:update_usage_data']({ node_online: true })
    mocks.handlers['node:update_usage_data']({ timestamp: '2026-12-20T07:00:30.123456789Z' })
    mocks.handlers['node:update_usage_data'](null)
    mocks.handlers['node:update_usage_data']('frame')
    await nextTick()
    expect(wrapper.vm.usageData).toEqual({ cpu_usage: 1 })

    wrapper.unmount()
  })

  it('does not clear live usage with a refresh that returns an empty snapshot', async () => {
    const wrapper = mount(Host)
    await nextTick()
    mocks.handlers.init({
      base_info: { node_uuid: 'node-123', node_name: 'node-123', node_online: true, node_system_info: { hostname: 'gpu-server' } },
      usage: { cpu_usage: 1 },
    })
    const liveFrame = { cpu_usage: 9, timestamp: '2026-12-20 10:00:10' }
    mocks.handlers['node:update_usage_data'](liveFrame)
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(liveFrame)

    // 先发起的补读带回空快照（发起时节点尚无遥测）：不能用空值把实时读数回退掉。
    mocks.handlers['overview:refresh']({
      base_info: { node_uuid: 'node-123', node_name: 'node-123', node_online: true, node_system_info: { hostname: 'gpu-server' } },
      usage: null,
    })
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(liveFrame)

    wrapper.unmount()
  })

  it('does not let a delayed older refresh snapshot regress newer live readings', async () => {
    const wrapper = mount(Host)
    await nextTick()
    mocks.handlers.init({
      base_info: { node_uuid: 'node-123', node_name: 'node-123', node_online: true, node_system_info: { hostname: 'gpu-server' } },
      usage: { cpu_usage: 1, timestamp: '2026-12-20T07:00:00.100000000Z' },
    })
    await nextTick()

    const liveFrame = { cpu_usage: 9, timestamp: '2026-12-20T07:00:05.200000000Z' }
    mocks.handlers['node:update_usage_data'](liveFrame)
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(liveFrame)

    // 先发起的补读带回较旧快照（07:00:03 早于实时帧 07:00:05）：不得回退读数。
    mocks.handlers['overview:refresh']({
      base_info: { node_uuid: 'node-123', node_name: 'node-123', node_online: true, node_system_info: { hostname: 'gpu-server' } },
      usage: { cpu_usage: 5, timestamp: '2026-12-20T07:00:03.150000000Z' },
    })
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(liveFrame)

    // 带回较新快照的补读照常应用。
    const newer = { cpu_usage: 7, timestamp: '2026-12-20T07:00:06.300000000Z' }
    mocks.handlers['overview:refresh']({
      base_info: { node_uuid: 'node-123', node_name: 'node-123', node_online: true, node_system_info: { hostname: 'gpu-server' } },
      usage: newer,
    })
    await nextTick()
    expect(wrapper.vm.usageData).toEqual(newer)

    wrapper.unmount()
  })

  it('reuses the client while reconnecting and clearing stale state when the node changes', async () => {
    const wrapper = mount(ReactiveHost)
    await nextTick()

    expect(mocks.connect).toHaveBeenLastCalledWith('node-a')
    mocks.handlers.init({
      base_info: {
        node_uuid: 'node-a',
        node_name: 'node-a',
        node_online: true,
      },
      usage: { cpu: 12 },
    })
    await nextTick()
    expect(wrapper.vm.baseInfo?.node_uuid).toBe('node-a')

    wrapper.vm.nodeUuid = 'node-b'
    await nextTick()

    expect(mocks.connect).toHaveBeenLastCalledWith('node-b')
    expect(wrapper.vm.baseInfo).toBeNull()
    expect(wrapper.vm.usageData).toBeNull()
    expect(wrapper.vm.online).toBe(false)

    wrapper.unmount()
    expect(mocks.disconnect).toHaveBeenCalledOnce()
  })

  it('does not connect without a node target and connects when a target becomes available', async () => {
    const wrapper = mount(EmptyTargetHost)
    await nextTick()

    expect(mocks.connect).not.toHaveBeenCalled()

    wrapper.vm.nodeUuid = 'node-late'
    await nextTick()
    expect(mocks.connect).toHaveBeenCalledWith('node-late')

    wrapper.vm.nodeUuid = ''
    await nextTick()
    expect(mocks.disconnect).toHaveBeenCalledOnce()

    wrapper.unmount()
    expect(mocks.disconnect).toHaveBeenCalledTimes(2)
  })
})
