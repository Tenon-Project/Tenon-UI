import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ContextCapacityIndicator from './ContextCapacityIndicator.vue'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const stubs = {
  VMenu: {
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
    props: ['location', 'contentClass', 'zIndex', 'closeOnContentClick'],
  },
  VBtn: {
    template: '<button v-bind="$attrs"><slot /></button>',
    props: ['icon', 'variant', 'size', 'ariaLabel'],
  },
}

const referenceStatus = {
  current_tokens: 43000,
  window_tokens: 64000,
  usage_ratio: 0.672,
  breakdown: [
    { key: 'system_tools', label: '系统工具', ratio: 0.086, color: '#4d9cff' },
    { key: 'messages', label: '消息', ratio: 0.553, color: '#38d3d6' },
    { key: 'system_prompt', label: '系统提示词', ratio: 0.187, color: '#9b6dff' },
    { key: 'skills', label: '技能', ratio: 0.121, color: '#ffb020' },
    { key: 'other', label: '其他', ratio: 0.053, color: '#c8d0dc' },
  ],
}

describe('Agent Core ContextCapacityIndicator', () => {
  it('renders the reference capacity popover summary and breakdown order', () => {
    const wrapper = mount(ContextCapacityIndicator, {
      props: { status: referenceStatus },
      global: { plugins: [createAgentCoreI18n()], stubs },
    })

    expect(wrapper.find('[data-test="context-capacity-popover"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('4.3万/6.4万（67.2%）')

    const rows = wrapper.findAll('[data-test^="context-capacity-row-"]')
    expect(rows.map((row) => row.attributes('data-test'))).toEqual([
      'context-capacity-row-system_tools',
      'context-capacity-row-messages',
      'context-capacity-row-system_prompt',
      'context-capacity-row-skills',
      'context-capacity-row-other',
    ])
    expect(wrapper.text()).toContain('消息')
    expect(wrapper.text()).toContain('55.3%')
  })

  it('keeps the low-usage indicator hidden', () => {
    const wrapper = mount(ContextCapacityIndicator, {
      props: {
        status: {
          current_tokens: 1200,
          window_tokens: 32000,
          usage_ratio: 0.038,
        },
      },
      global: { plugins: [createAgentCoreI18n()], stubs },
    })

    expect(wrapper.find('[data-test="context-capacity-popover"]').exists()).toBe(false)
  })
})
