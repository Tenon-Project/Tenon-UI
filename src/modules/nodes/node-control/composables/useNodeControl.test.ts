import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

const mocks = vi.hoisted(() => {
  const handlers: Record<string, (data: unknown) => void> = {}
  const connectionHandlers = new Set<(snapshot: { status: string; nodeUuid: string; reconnectAttempt: number; error: string | null }) => void>()
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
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
    subscribe = (action: string, handler: (data: unknown) => void) =>
      mocks.subscribe(action, handler)
    subscribeConnection = (handler: (snapshot: { status: string; nodeUuid: string; reconnectAttempt: number; error: string | null }) => void) =>
      mocks.subscribeConnection(handler)
  },
}))

import { useNodeControl } from './useNodeControl'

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
    mocks.connect.mockClear()
    mocks.disconnect.mockClear()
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
