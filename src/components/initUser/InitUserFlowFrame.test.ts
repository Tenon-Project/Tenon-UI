import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import InitUserFlowFrame from './InitUserFlowFrame.vue'

const stubs = {
  VIcon: { template: '<i />' },
  VDivider: { template: '<hr />' },
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
  ThemeToggle: { template: '<button data-test="theme-toggle" />' },
  LanguageToggle: { template: '<button data-test="language-toggle" />' },
}

function mountFrame(props: Record<string, unknown> = {}) {
  return mount(InitUserFlowFrame, {
    props: {
      steps: ['编辑用户信息', '绑定动态验证码', '完成'],
      modelValue: 1,
      submitting: false,
      nextText: '提交并下一步',
      finishText: '完成',
      ...props,
    },
    slots: {
      default: '<div data-test="frame-slot">content</div>',
    },
    global: {
      mocks: {
        $t: (key: string) => key,
      },
      stubs,
    },
  })
}

describe('InitUserFlowFrame', () => {
  it('renders one active step and emits next from the footer action', async () => {
    const wrapper = mountFrame()

    expect(wrapper.find('[data-test="frame-slot"]').exists()).toBe(true)
    expect(wrapper.findAll('.init-user-flow__step')[0].classes()).toContain('is-active')

    await wrapper.find('[data-test="init-user-flow-next"]').trigger('click')

    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it('renders the finish action on the final step', async () => {
    const wrapper = mountFrame({ modelValue: 3 })

    await wrapper.find('[data-test="init-user-flow-finish"]').trigger('click')

    expect(wrapper.emitted('finish')).toHaveLength(1)
  })
})
