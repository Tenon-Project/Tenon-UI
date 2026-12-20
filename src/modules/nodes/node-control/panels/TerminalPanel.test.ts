import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import TerminalPanel from './TerminalPanel.vue'

describe('TerminalPanel', () => {
  it('keeps the mature terminal reachable through the typed node control client', () => {
    const client = {
      subscribe: vi.fn(() => vi.fn()),
      subscribeAll: vi.fn(() => vi.fn()),
      send: vi.fn(() => true),
    }
    const wrapper = mount(TerminalPanel, {
      props: {
        client,
        nodeUuid: 'node-123',
        online: true,
        baseInfo: {
          node_uuid: 'node-123',
          node_name: 'worker-01',
          node_online: true,
          node_description: '',
          node_group_id: null,
          node_group: null,
          node_tags: [],
          safe_flags: {},
          node_system_info: {
            hostname: 'worker-01',
            system_type: 'Linux',
            system_version: '',
            system_build_version: '',
            system_boot_time: '',
            cpu_architecture: 'x86_64',
            memory_total: 0,
            swap_total: 0,
            core_count: 0,
            processor_count: 0,
          },
        },
      },
      global: {
        stubs: {
          NodeTerminal: {
            name: 'NodeTerminal',
            props: ['client', 'node_uuid', 'online', 'os'],
            template: '<div data-testid="mature-terminal" />',
          },
        },
      },
    })

    const terminal = wrapper.findComponent({ name: 'NodeTerminal' })
    expect(terminal.exists()).toBe(true)
    expect(terminal.props('client')).toStrictEqual(client)
    expect(terminal.props('node_uuid')).toBe('node-123')
    expect(terminal.props('online')).toBe(true)
    expect(terminal.props('os')).toBe('Linux')
  })
})
