import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import CheckTwoFactor from './check.vue'

const twoFactorState = {
  preferred_method: 'totp',
  methods: [
    {
      id: 'totp',
      name: '身份验证器',
      default_verifier_style: 'totp.code.inline',
      verifier_styles: [
        {
          id: 'totp.code.inline',
          style: 'code_input',
          component: 'builtin:two-factor-code',
          scopes: ['operation'],
          input: {
            length: 6,
          },
        },
      ],
    },
  ],
}

const stubs = {
  VDialog: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div data-test="dialog"><slot /></div>',
  },
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<div><slot /></div>' },
  VSelect: {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }}</option></select>',
  },
  VTextField: {
    props: ['modelValue', 'label', 'disabled', 'errorMessages'],
    emits: ['update:modelValue'],
    template: '<label><span>{{ label }}</span><input data-test="recovery-code" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)"><small v-if="errorMessages && errorMessages.length">{{ errorMessages[0] }}</small></label>',
  },
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
  TwoFactorVerifier: {
    props: ['modelValue', 'method', 'error', 'errorMessage'],
    emits: ['update:modelValue', 'complete', 'submit'],
    template: `
      <div data-test="embedded-two-factor">
        <input
          data-test="two-factor-code"
          :value="modelValue"
          @input="$emit('update:modelValue', $event.target.value); $event.target.value.length >= 6 && $emit('complete', $event.target.value)"
          @keydown.enter.prevent="$emit('submit')"
        >
        <span v-if="errorMessage">{{ errorMessage }}</span>
      </div>`,
  },
}

function mountDialog(props: Record<string, unknown> = {}) {
  return mount(CheckTwoFactor, {
    props: {
      close: vi.fn(),
      confirm: vi.fn(),
      previewState: twoFactorState,
      ...props,
    },
    global: {
      mocks: {
        $t: (key: string) => {
          const messages: Record<string, string> = {
            'common.feedback.operationFailed': '操作失败',
            'common.loading': '加载中',
            'twoFactor.actions.verify': '验证',
            'twoFactor.check.title': '操作验证',
            'twoFactor.check.subtitle': '请输入验证码',
            'twoFactor.check.methodLabel': '验证方式',
            'twoFactor.check.noMethod': '当前账号暂无可用的验证方式',
            'twoFactor.check.verifyFailed': '验证未通过，请重新输入',
            'twoFactor.recoveryCodes.inputLabel': '恢复码',
            'twoFactor.recoveryCodes.useRecoveryCode': '使用恢复码',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('CheckTwoFactor', () => {
  it('uses the embedded verifier and does not auto-submit when it completes', async () => {
    const previewVerify = vi.fn(async () => undefined)
    const confirm = vi.fn()
    const wrapper = mountDialog({ previewVerify, confirm })
    await flushPromises()

    expect(wrapper.find('[data-test="embedded-two-factor"]').exists()).toBe(true)
    await wrapper.find('[data-test="two-factor-code"]').setValue('123456')
    await flushPromises()

    expect(previewVerify).not.toHaveBeenCalled()

    await wrapper.find('[data-test="two-factor-check-submit"]').trigger('click')
    await flushPromises()

    expect(previewVerify).toHaveBeenCalledWith('123456', 'totp')
    expect(confirm).toHaveBeenCalledWith('123456')
  })

  it('clears the embedded code and shows an error after verification failure', async () => {
    const previewVerify = vi.fn(async () => {
      throw new Error('invalid')
    })
    const wrapper = mountDialog({ previewVerify })
    await flushPromises()

    await wrapper.find('[data-test="two-factor-code"]').setValue('000000')
    await wrapper.find('[data-test="two-factor-check-submit"]').trigger('click')
    await flushPromises()

    expect(previewVerify).toHaveBeenCalledWith('000000', 'totp')
    expect(wrapper.text()).toContain('验证未通过，请重新输入')
  })

  it('submits recovery codes through the recovery method branch', async () => {
    const previewVerify = vi.fn(async () => undefined)
    const confirm = vi.fn()
    const wrapper = mountDialog({ previewVerify, confirm })
    await flushPromises()

    await wrapper.find('[data-test="two-factor-use-recovery"]').trigger('click')
    await wrapper.find('[data-test="recovery-code"]').setValue('R-1234-ABCD')
    await wrapper.find('[data-test="two-factor-check-submit"]').trigger('click')
    await flushPromises()

    expect(previewVerify).toHaveBeenCalledWith('R-1234-ABCD', 'recovery')
    expect(confirm).toHaveBeenCalledWith('R-1234-ABCD')
  })

  it('shows an empty-method state without rendering the verifier', async () => {
    const wrapper = mountDialog({
      previewState: {
        preferred_method: '',
        methods: [],
      },
    })
    await flushPromises()

    expect(wrapper.find('[data-test="embedded-two-factor"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('当前账号暂无可用的验证方式')
  })
})
