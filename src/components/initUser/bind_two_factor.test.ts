import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import InitUserBindTwoFactor from './bind_two_factor.vue'

vi.mock('@/scripts/utils/initUser', () => ({
  default: {
    checkTwoFactorCode: vi.fn(async () => ({ data: {} })),
  },
}))

const verifierStub = {
  props: ['modelValue', 'method', 'context', 'errorMessage'],
  emits: ['update:modelValue', 'complete', 'submit'],
  template: `
    <div :data-method="method?.id" :data-qrcode="context?.qrcode || ''">
      <input
        data-test="two-factor-code"
        :value="modelValue"
        @input="$emit('update:modelValue', $event.target.value); $event.target.value.length >= 6 && $emit('complete', $event.target.value)"
        @keydown.enter.prevent="$emit('submit')"
      >
      <span v-if="errorMessage" data-test="verify-error">{{ errorMessage }}</span>
    </div>`,
}

const stubs = {
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VIcon: { template: '<i />' },
  TwoFactorVerifier: verifierStub,
  'two-factor-verifier': verifierStub,
}

function mountCard(props: Record<string, unknown> = {}) {
  return mount(InitUserBindTwoFactor, {
    props: {
      context: {
        method: 'totp',
        qrcode: 'otpauth://totp/tenon',
        default_verifier_style: 'totp.qr.inline',
        verifier_styles: [
          {
            id: 'totp.qr.inline',
            style: 'bind_qrcode',
            component: 'builtin:two-factor-bind-qrcode',
            scopes: ['bind'],
            input: { length: 6 },
          },
        ],
      },
      ...props,
    },
    global: {
      mocks: {
        $t: (key: string) => {
          const messages: Record<string, string> = {
            'common.feedback.operationFailed': '操作失败',
            'twoFactor.bind.title': '绑定二次验证方式',
            'twoFactor.bind.qrInstruction': '请扫描上方的二维码并输入动态验证码',
            'twoFactor.validation.tokenIncomplete': '动态验证码未填写完整',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('InitUserBindTwoFactor', () => {
  it('uses the embedded verifier and waits for explicit submit', async () => {
    const confirmCode = vi.fn(async () => ({ data: {} }))
    const wrapper = mountCard({ confirmCode })

    expect(wrapper.find('[data-test="init-user-two-factor"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="init-user-two-factor-verifier"]').attributes('data-qrcode')).toBe('otpauth://totp/tenon')

    await wrapper.find('[data-test="two-factor-code"]').setValue('123456')
    await flushPromises()
    expect(confirmCode).not.toHaveBeenCalled()

    const submit = wrapper.vm.submit()
    await flushPromises()

    expect(submit).toBeInstanceOf(Promise)
    expect(confirmCode).toHaveBeenCalledWith('123456')
  })

  it('shows an error when the embedded verifier has not completed', async () => {
    const confirmCode = vi.fn(async () => ({ data: {} }))
    const wrapper = mountCard({ confirmCode })

    expect(wrapper.vm.submit()).toBeUndefined()
    await flushPromises()
    expect(wrapper.text()).toContain('动态验证码未填写完整')
    expect(confirmCode).not.toHaveBeenCalled()
  })

  it('keeps the verifier visible and clears code when submit fails', async () => {
    const confirmCode = vi.fn(async () => {
      throw new Error('invalid')
    })
    const wrapper = mountCard({ confirmCode })

    await wrapper.find('[data-test="two-factor-code"]').setValue('000000')
    await flushPromises()
    await expect(wrapper.vm.submit()).rejects.toThrow('invalid')
    await flushPromises()

    expect(confirmCode).toHaveBeenCalledWith('000000')
    expect(wrapper.find('[data-test="verify-error"]').exists()).toBe(true)
    expect((wrapper.find('[data-test="two-factor-code"]').element as HTMLInputElement).value).toBe('')
  })

  it('forwards enter submit from embedded verifier to parent via request-submit', async () => {
    const wrapper = mountCard()

    await wrapper.find('[data-test="two-factor-code"]').trigger('keydown.enter')
    expect(wrapper.emitted('request-submit')).toHaveLength(1)
  })
})
