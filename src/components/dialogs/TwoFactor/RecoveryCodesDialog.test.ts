import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import RecoveryCodesDialog from './RecoveryCodesDialog.vue'

const stubs = {
  VDialog: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div data-test="dialog"><slot /></div>',
  },
  VCard: { template: '<section><slot /></section>' },
  VCardTitle: { template: '<header><slot /></header>' },
  VCardText: { template: '<main><slot /></main>' },
  VCardActions: { template: '<footer><slot /></footer>' },
  VAlert: { template: '<div data-test="warning"><slot /></div>' },
  VDivider: { template: '<hr />' },
  VSpacer: { template: '<span />' },
  VIcon: {
    props: ['icon', 'color'],
    template: '<i :data-icon="icon" :data-color="color" />',
  },
  VBtn: {
    props: ['disabled', 'loading', 'color', 'variant'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" :data-color="color" :data-variant="variant" @click="$emit(\'click\')"><slot /></button>',
  },
}

function mountDialog(props: Record<string, unknown> = {}) {
  return mount(RecoveryCodesDialog, {
    props: {
      modelValue: true,
      codes: ['A7KD-3QPW', 'N4LM-8T2X'],
      ...props,
    },
    global: {
      mocks: {
        $t: (key: string) => {
          const messages: Record<string, string> = {
            'common.actions.close': '关闭',
            'twoFactor.recoveryCodes.title': '恢复码',
            'twoFactor.recoveryCodes.subtitle': '请妥善保存以下恢复码，每个恢复码只能使用一次',
            'twoFactor.recoveryCodes.warning': '恢复码可用于在无法使用常规二次验证方式时登录，请勿泄露给他人',
            'twoFactor.recoveryCodes.noCodes': '暂无恢复码',
            'twoFactor.recoveryCodes.regenerate': '重新生成',
            'twoFactor.recoveryCodes.copy': '复制全部',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('RecoveryCodesDialog', () => {
  it('renders a neutral recovery-code dialog with the code list', () => {
    const wrapper = mountDialog()

    expect(wrapper.find('[data-test="two-factor-recovery-dialog"]').exists()).toBe(true)
    expect(wrapper.find('header').classes()).not.toContain('bg-primary')
    expect(wrapper.text()).toContain('恢复码')
    expect(wrapper.text()).toContain('A7KD-3QPW')
    expect(wrapper.text()).toContain('N4LM-8T2X')
    expect(wrapper.get('i[data-icon="mdi-key-chain"]').attributes('data-color')).toBe('primary')
  })

  it('emits generate, copy and close actions', async () => {
    const wrapper = mountDialog()
    const buttons = wrapper.findAll('button')

    await buttons[0].trigger('click')
    await buttons[1].trigger('click')
    await buttons[2].trigger('click')

    expect(wrapper.emitted('generate')).toHaveLength(1)
    expect(wrapper.emitted('copy')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([false])
  })

  it('disables copy and shows an empty state without recovery codes', () => {
    const wrapper = mountDialog({ codes: [] })
    const buttons = wrapper.findAll('button')

    expect(wrapper.text()).toContain('暂无恢复码')
    expect(buttons[1].attributes('disabled')).toBeDefined()
  })

  it('disables regeneration while recovery codes are loading', () => {
    const wrapper = mountDialog({ loading: true })
    const buttons = wrapper.findAll('button')

    expect(buttons[0].attributes('disabled')).toBeDefined()
  })
})
