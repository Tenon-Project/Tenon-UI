import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import InstallWizardFrame from './InstallWizardFrame.vue'

const stubs = {
  VIcon: { template: '<i />' },
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(`click`)"><slot /></button>',
  },
  VDivider: { template: '<hr class="install-wizard__action-divider" />' },
  ThemeToggle: { template: '<button data-test="theme-toggle" />' },
  LanguageToggle: { template: '<button data-test="language-toggle" />' },
}

function mountFrame(props: Record<string, unknown> = {}) {
  return mount(InstallWizardFrame, {
    props: {
      steps: ['基础设施配置', '连接测试', '管理员账户', '站点与安全', '完成安装'],
      modelValue: 1,
      nextText: '开始安装',
      previousText: '上一步',
      submitting: false,
      showPrevious: false,
      ...props,
    },
    slots: {
      default: '<div data-test="install-slot">content</div>',
    },
    global: {
      mocks: {
        $t: (key: string) => key,
      },
      stubs,
    },
  })
}

describe('InstallWizardFrame', () => {
  it('renders the wizard steps and emits next', async () => {
    const wrapper = mountFrame()

    expect(wrapper.find('[data-test="install-slot"]').exists()).toBe(true)
    expect(wrapper.findAll('.install-wizard__step')).toHaveLength(5)
    expect(wrapper.findAll('.install-wizard__step')[0].classes()).toContain('is-active')
    expect(wrapper.find('.install-wizard__action-divider').exists()).toBe(true)

    await wrapper.find('[data-test="install-wizard-next"]').trigger('click')

    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it('emits previous when the previous action is shown', async () => {
    const wrapper = mountFrame({ modelValue: 3, showPrevious: true })

    await wrapper.find('[data-test="install-wizard-previous"]').trigger('click')

    expect(wrapper.emitted('previous')).toHaveLength(1)
  })

  it('hides the action divider on the final step without actions', () => {
    const wrapper = mountFrame({ modelValue: 5 })

    expect(wrapper.find('.install-wizard__action-divider').exists()).toBe(false)
  })

  it('emits select-step when clicking a completed step', async () => {
    const wrapper = mountFrame({ modelValue: 3, showPrevious: true })

    await wrapper.findAll('.install-wizard__step')[0].trigger('click')

    expect(wrapper.emitted('select-step')).toEqual([[1]])
  })
})
