import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ContextSelectors from './ContextSelectors.vue'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const stubs = {
  VMenu: {
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
    props: ['location', 'contentClass', 'closeOnContentClick', 'zIndex'],
  },
  VBtn: {
    template: '<button v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\')"><slot name="prepend" /><slot /></button>',
    props: ['disabled', 'icon', 'variant', 'density', 'size', 'ariaLabel'],
  },
  VList: {
    template: '<div v-bind="$attrs" role="menu"><slot /></div>',
    props: ['density', 'ariaLabel'],
  },
  VListItem: {
    template: '<button v-bind="$attrs" :disabled="disabled" type="button" @click="!disabled && $emit(\'click\')"><slot name="prepend" /><slot /><slot name="append" /></button>',
    props: ['disabled'],
  },
  VDivider: { template: '<hr />' },
  VIcon: {
    template: '<span :data-icon="icon"><slot /></span>',
    props: ['icon', 'size'],
  },
  VSwitch: {
    template: '<input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', !modelValue)" />',
    props: ['modelValue', 'disabled', 'color', 'density', 'hideDetails'],
  },
}

function mountSelectors(props: Record<string, unknown> = {}) {
  return mount(ContextSelectors, {
    props,
    global: { plugins: [createAgentCoreI18n()], stubs },
  })
}

describe('Agent Core ContextSelectors', () => {
  it('renders the compact tools menu without duplicated approval policy rows', () => {
    const wrapper = mountSelectors()

    expect(wrapper.find('[data-test="agent-tools-menu"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="agent-tools-menu-add-files"]').text()).toContain('添加文件和图片')
    expect(wrapper.find('[data-test="agent-tools-menu-artifact"]').text()).toContain('附件上传')
    expect(wrapper.find('[data-test="agent-tools-menu-plan-mode"]').text()).toContain('计划模式')
    expect(wrapper.find('[data-test="agent-tools-menu-plugin-tools"]').text()).toContain('可用工具')
    expect(wrapper.text()).not.toContain('请求批准')
    expect(wrapper.text()).not.toContain('策略来源')
  })

  it('emits the existing attachment picker event', async () => {
    const wrapper = mountSelectors()

    await wrapper.find('[data-test="agent-tools-menu-add-files"]').trigger('click')

    expect(wrapper.emitted('pick-attachment')?.[0]).toEqual([])
  })

  it('emits the existing mode-change contract from the plan row', async () => {
    const wrapper = mountSelectors({ mode: 'build' })

    await wrapper.find('[data-test="agent-tools-menu-plan-mode"]').trigger('click')

    expect(wrapper.emitted('mode-change')?.[0]).toEqual(['plan'])
  })

  it('shows plugin tools disabled in plan mode', () => {
    const wrapper = mountSelectors({ mode: 'plan' })

    expect(wrapper.find('[data-test="agent-tools-menu-plugin-tools"]').attributes('disabled')).toBeDefined()
  })
})
