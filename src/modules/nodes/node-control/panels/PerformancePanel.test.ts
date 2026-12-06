import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PerformancePanel from './PerformancePanel.vue'

const client = {
  send: () => true,
  subscribe: () => () => undefined,
  subscribeAll: () => () => undefined,
}
const stubs = {
  NodePerformanceRecord: {
    props: ['hasAccelerators'],
    template: '<div data-testid="accelerator-flag">{{ hasAccelerators }}</div>',
  },
}

describe('PerformancePanel', () => {
  it('does not advertise accelerator telemetry when the current node reports none', () => {
    const wrapper = mount(PerformancePanel, {
      props: { client, usageData: { accelerators: [] } },
      global: { stubs },
    })

    expect(wrapper.get('[data-testid="accelerator-flag"]').text()).toBe('false')
  })

  it('exposes accelerator telemetry only when the node reports an accelerator', () => {
    const wrapper = mount(PerformancePanel, {
      props: { client, usageData: { accelerators: [{ name: 'NVIDIA A10' }] } },
      global: { stubs },
    })

    expect(wrapper.get('[data-testid="accelerator-flag"]').text()).toBe('true')
  })
})
