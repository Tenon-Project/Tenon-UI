import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ForceBindTwoFactor from './force_bind.vue'

const userStore = { enable2FA: false }

vi.mock('@/store/userInfo', () => ({
  useUserStore: () => userStore,
}))

vi.mock('@/scripts/utils/localConfigUtils', () => ({
  default: {
    load_userinfo: () => ({ email: 'admin@example.com' }),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiError: vi.fn(),
    showSuccess: vi.fn(),
  },
}))

const verifierStub = {
  props: ['modelValue', 'method', 'context', 'errorMessage', 'disabled', 'loading'],
  emits: ['update:modelValue', 'complete', 'submit'],
  template: `
    <div :data-method="method?.id" :data-qrcode="context?.qrcode || ''">
      <input
        data-test="two-factor-code"
        :value="modelValue"
        :disabled="disabled || loading"
        @input="$emit('update:modelValue', $event.target.value); $event.target.value.length >= 6 && $emit('complete', $event.target.value)"
        @keydown.enter.prevent="$emit('submit')"
      >
      <span v-if="errorMessage" data-test="verify-error">{{ errorMessage }}</span>
    </div>`,
}

const stubs = {
  VDialog: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div data-test="dialog"><slot /></div>',
  },
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VEmptyState: { template: '<div data-test="empty-state"><slot name="media" /><slot name="title" /><slot name="text" /></div>' },
  VIcon: { template: '<i />' },
  VTextField: {
    props: ['modelValue', 'label', 'disabled', 'errorMessages'],
    emits: ['update:modelValue'],
    template: `
      <label>
        <span>{{ label }}</span>
        <input
          :data-test="$attrs['data-test']"
          :value="modelValue"
          :disabled="disabled"
          @input="$emit('update:modelValue', $event.target.value)"
        >
        <small v-if="errorMessages && errorMessages.length">{{ errorMessages[0] }}</small>
      </label>`,
  },
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
  TwoFactorVerifier: verifierStub,
  'two-factor-verifier': verifierStub,
}

function mountDialog(props: Record<string, unknown> = {}) {
  userStore.enable2FA = false
  return mount(ForceBindTwoFactor, {
    props: {
      close: vi.fn(),
      confirm: vi.fn(),
      previewSendEmailCode: vi.fn(async () => ({ data: { interval: 60, code_len: 6 } })),
      previewVerifyEmailCode: vi.fn(async () => ({
        data: {
          method: 'totp',
          qrcode: 'otpauth://totp/tenon',
          secret: 'SECRET',
          default_verifier_style: 'totp.qr.inline',
          verifier_styles: [
            {
              id: 'totp.qr.inline',
              style: 'bind_qrcode',
              component: 'builtin:two-factor-bind-qrcode',
              scopes: ['bind'],
              input: { length: 6 },
              props: { qrcode_field: 'qrcode', secret_field: 'secret' },
            },
          ],
        },
      })),
      previewConfirmCode: vi.fn(async () => ({ data: {} })),
      ...props,
    },
    global: {
      mocks: {
        $t: (key: string, params?: Record<string, unknown>) => {
          const messages: Record<string, string> = {
            'common.feedback.operationFailed': '操作失败',
            'twoFactor.actions.sendCode': '发送验证码',
            'twoFactor.actions.submitNext': '提交并下一步',
            'twoFactor.bind.completeText': '您已完成绑定流程，您可以开始使用本系统',
            'twoFactor.bind.completeTitle': '完成',
            'twoFactor.bind.forceSubtitle': '站点已启用强制二次验证绑定，您需完成绑定后方可进行其他操作',
            'twoFactor.bind.qrInstruction': '请扫描上方的二维码并输入动态验证码',
            'twoFactor.bind.title': '绑定二次验证方式',
            'twoFactor.cooldown': `冷却中（${params?.seconds || 0}s）`,
            'twoFactor.fields.code': '验证码',
            'twoFactor.fields.email': '邮箱',
            'twoFactor.messages.emailSent': '发送成功，请检查您的邮箱',
            'twoFactor.steps.complete': '完成',
            'twoFactor.steps.email': '验证邮箱',
            'twoFactor.steps.token': '绑定动态验证码',
            'twoFactor.validation.codeRequired': '验证码未填写',
            'twoFactor.validation.tokenIncomplete': '动态验证码未填写完整',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('ForceBindTwoFactor', () => {
  it('verifies email before moving to the embedded QR verifier step', async () => {
    const previewSendEmailCode = vi.fn(async () => ({ data: { interval: 60, code_len: 6 } }))
    const previewVerifyEmailCode = vi.fn(async () => ({
      data: {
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
    }))
    const wrapper = mountDialog({ previewSendEmailCode, previewVerifyEmailCode })
    await flushPromises()

    expect(wrapper.find('[data-test="force-bind-dialog"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('验证邮箱')
    expect((wrapper.find('input[data-test="force-bind-email-code"]').element as HTMLInputElement).disabled).toBe(false)

    await wrapper.find('[data-test="force-bind-send-code"]').trigger('click')
    await flushPromises()
    expect(previewSendEmailCode).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('冷却中（60s）')

    await wrapper.find('[data-test="force-bind-submit"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('验证码未填写')
    expect(previewVerifyEmailCode).not.toHaveBeenCalled()

    await wrapper.find('input[data-test="force-bind-email-code"]').setValue('654321')
    await wrapper.find('[data-test="force-bind-submit"]').trigger('click')
    await flushPromises()

    expect(previewVerifyEmailCode).toHaveBeenCalledWith('654321')
    expect(wrapper.find('[data-test="force-bind-code-verifier"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="force-bind-code-verifier"]').attributes('data-qrcode')).toBe('otpauth://totp/tenon')
  })

  it('does not confirm the second step until the submit action is clicked', async () => {
    const previewConfirmCode = vi.fn(async () => ({ data: {} }))
    const close = vi.fn()
    const wrapper = mountDialog({ previewConfirmCode, close })
    await flushPromises()

    await wrapper.find('input[data-test="force-bind-email-code"]').setValue('654321')
    await wrapper.find('[data-test="force-bind-submit"]').trigger('click')
    await flushPromises()

    await wrapper.find('[data-test="two-factor-code"]').setValue('123456')
    await flushPromises()
    expect(previewConfirmCode).not.toHaveBeenCalled()

    await wrapper.find('[data-test="force-bind-submit"]').trigger('click')
    await flushPromises()

    expect(previewConfirmCode).toHaveBeenCalledWith('123456')
    expect(userStore.enable2FA).toBe(true)
    expect(wrapper.find('[data-test="force-bind-complete"]').exists()).toBe(true)

    await wrapper.find('[data-test="force-bind-finish"]').trigger('click')
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('keeps the embedded verifier step open and shows an error when confirmation fails', async () => {
    const previewConfirmCode = vi.fn(async () => {
      throw new Error('invalid')
    })
    const wrapper = mountDialog({ previewConfirmCode })
    await flushPromises()

    await wrapper.find('input[data-test="force-bind-email-code"]').setValue('654321')
    await wrapper.find('[data-test="force-bind-submit"]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-test="two-factor-code"]').setValue('000000')
    await wrapper.find('[data-test="force-bind-submit"]').trigger('click')
    await flushPromises()

    expect(previewConfirmCode).toHaveBeenCalledWith('000000')
    expect(wrapper.text()).toContain('操作失败')
    expect(wrapper.find('[data-test="force-bind-complete"]').exists()).toBe(false)
  })
})
