import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

const displayBrowserDateTime = vi.hoisted(() => vi.fn(() => '浏览器本地时间'))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/scripts/utils/format', () => ({
  default: { formatBytes: (value: number) => `${value} B` },
}))

vi.mock('@/shared/time/datetime', () => ({ displayBrowserDateTime }))

import NodeInfo from './nodeInfo.vue'

describe('nodeInfo', () => {
  it('renders the node boot time in the browser time zone', () => {
    const wrapper = mount(NodeInfo, {
      props: {
        node_base_info: {
          node_name: 'node-1',
          node_uuid: 'node-1',
          node_online: false,
          node_group_id: null,
          node_group: null,
          node_description: null,
          node_tags: [],
          safe_flags: {},
          node_system_info: {
            hostname: 'node-1',
            system_type: 'Linux',
            system_version: '6.6',
            system_build_version: '',
            system_boot_time: '2025-01-15T14:30:00+00:00',
            cpu_architecture: 'x86_64',
            core_count: 4,
            processor_count: 8,
            memory_total: 4096,
            swap_total: 1024,
          },
        },
      },
      global: { stubs: { VChip: true } },
    })

    expect(displayBrowserDateTime).toHaveBeenCalledWith('2025-01-15T14:30:00+00:00')
    expect(wrapper.text()).toContain('浏览器本地时间')
  })
})
