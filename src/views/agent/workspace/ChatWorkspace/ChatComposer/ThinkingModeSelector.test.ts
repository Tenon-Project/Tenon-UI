import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ThinkingModeSelector from './ThinkingModeSelector.vue'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const stubs = {
  VMenu: {
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
    props: ['location', 'contentClass', 'zIndex', 'contained'],
  },
  VBtn: {
    template: '<button v-bind="$attrs" :disabled="disabled"><slot name="prepend" /><slot /><slot name="append" /></button>',
    props: ['disabled', 'variant', 'density', 'size', 'ariaLabel'],
  },
  VList: {
    template: '<div v-bind="$attrs" role="listbox"><slot /></div>',
    props: ['density', 'ariaLabel'],
  },
  VListItem: {
    template: '<div v-bind="$attrs" role="option" :aria-selected="active ? \'true\' : \'false\'" @click="$emit(\'click\')"><slot /><slot name="append" /></div>',
    props: ['active', 'rounded'],
  },
  VIcon: {
    template: '<span :data-icon="icon" />',
    props: ['icon', 'size', 'color'],
  },
}

describe('Agent Core ThinkingModeSelector', () => {
  it('renders the design option set with auto selected', () => {
    const wrapper = mount(ThinkingModeSelector, { global: { plugins: [createAgentCoreI18n()], stubs } })

    expect(wrapper.find('[data-test="thinking-mode-trigger"]').text()).toContain('思考自动')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(5)
    expect(wrapper.find('[data-test="thinking-mode-option-auto"]').attributes('aria-current')).toBe('true')
    expect(wrapper.find('[data-test="thinking-mode-option-xhigh"]').text()).toContain('最高')
  })

  it('emits the existing thinking mode value when an option is selected', async () => {
    const wrapper = mount(ThinkingModeSelector, { global: { plugins: [createAgentCoreI18n()], stubs } })

    await wrapper.find('[data-test="thinking-mode-option-xhigh"]').trigger('click')

    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['xhigh'])
  })

  it('does not emit when disabled', async () => {
    const wrapper = mount(ThinkingModeSelector, {
      props: { disabled: true },
      global: { plugins: [createAgentCoreI18n()], stubs },
    })

    await wrapper.find('[data-test="thinking-mode-option-low"]').trigger('click')

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})
