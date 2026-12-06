import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import BindTwoFactor from './bind.vue'

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

const baseMethods = [
  {
    id: 'totp',
    name: '身份验证器',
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
  {
    id: 'email',
    name: '邮箱验证码',
    default_verifier_style: 'email.code.inline',
    verifier_styles: [
      {
        id: 'email.code.inline',
        style: 'code_input',
        component: 'builtin:two-factor-code',
        scopes: ['bind'],
        input: { length: 6 },
      },
    ],
  },
]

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
  VProgressLinear: { template: '<div data-test="progress" />' },
  VSelect: {
    props: ['modelValue', 'items', 'label', 'disabled'],
    emits: ['update:modelValue'],
    template: `
      <label>
        <span>{{ label }}</span>
        <select
          data-test="method-select"
          :value="modelValue"
          :disabled="disabled"
          @change="$emit('update:modelValue', $event.target.value)"
        >
          <option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select>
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

function qrStart(method = 'totp') {
  return {
    data: {
      method,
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
  }
}

function codeStart(method = 'email') {
  return {
    data: {
      method,
      default_verifier_style: 'email.code.inline',
      verifier_styles: [
        {
          id: 'email.code.inline',
          style: 'code_input',
          component: 'builtin:two-factor-code',
          scopes: ['bind'],
          input: { length: 6 },
        },
      ],
    },
  }
}

function mountDialog(props: Record<string, unknown> = {}) {
  return mount(BindTwoFactor, {
    props: {
      flag: true,
      inputLen: 6,
      method: 'totp',
      methods: baseMethods,
      previewStart: vi.fn(async (method: string) => qrStart(method)),
      previewConfirm: vi.fn(async () => ({ data: {} })),
      ...props,
    },
    global: {
      mocks: {
        $t: (key: string) => {
          const messages: Record<string, string> = {
            'api.twoFactor.bindSuccess': '绑定成功',
            'common.feedback.operationFailed': '操作失败',
            'twoFactor.actions.verify': '验证',
            'twoFactor.bind.qrInstruction': '请扫描上方的二维码并输入动态验证码',
            'twoFactor.bind.subtitle': '请选择或确认二次验证方式，并输入该方式提供的验证码。',
            'twoFactor.check.methodLabel': '验证方式',
            'twoFactor.check.noMethod': '当前账号暂无可用的验证方式',
            'twoFactor.check.title': '操作验证',
            'twoFactor.check.verifyFailed': '验证未通过，请重新输入',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('BindTwoFactor', () => {
  it('starts binding and uses the embedded QR verifier without auto-confirming on completion', async () => {
    const previewStart = vi.fn(async (method: string) => qrStart(method))
    const previewConfirm = vi.fn(async () => ({ data: {} }))
    const wrapper = mountDialog({ previewStart, previewConfirm })
    await flushPromises()

    expect(previewStart).toHaveBeenCalledWith('totp')
    expect(wrapper.text()).toContain('请扫描上方的二维码并输入动态验证码')
    expect(wrapper.find('[data-test="two-factor-bind-verifier"]').attributes('data-qrcode')).toBe('otpauth://totp/tenon')

    await wrapper.find('[data-test="two-factor-code"]').setValue('123456')
    await flushPromises()

    expect(previewConfirm).not.toHaveBeenCalled()

    await wrapper.find('[data-test="two-factor-bind-submit"]').trigger('click')
    await flushPromises()

    expect(previewConfirm).toHaveBeenCalledWith('123456', 'totp')
    expect(wrapper.emitted('success')).toHaveLength(1)
  })

  it('keeps the code verifier on step one and restarts when the method changes', async () => {
    const previewStart = vi.fn(async (method: string) => codeStart(method))
    const wrapper = mountDialog({ method: 'email', previewStart })
    await flushPromises()

    expect(wrapper.text()).toContain('请选择或确认二次验证方式')
    expect(wrapper.find('[data-test="two-factor-bind-verifier"]').attributes('data-method')).toBe('email')

    await wrapper.find('[data-test="two-factor-code"]').setValue('123456')
    await wrapper.find('[data-test="method-select"]').setValue('totp')
    await flushPromises()

    expect(previewStart).toHaveBeenLastCalledWith('totp')
    expect((wrapper.find('[data-test="two-factor-code"]').element as HTMLInputElement).value).toBe('')
  })

  it('keeps the dialog open and shows verifier error text when confirmation fails', async () => {
    const previewConfirm = vi.fn(async () => {
      throw new Error('invalid')
    })
    const wrapper = mountDialog({ previewConfirm })
    await flushPromises()

    await wrapper.find('[data-test="two-factor-code"]').setValue('000000')
    await wrapper.find('[data-test="two-factor-bind-submit"]').trigger('click')
    await flushPromises()

    expect(previewConfirm).toHaveBeenCalledWith('000000', 'totp')
    expect(wrapper.text()).toContain('验证未通过，请重新输入')
    expect(wrapper.emitted('success')).toBeUndefined()
  })

  it('shows an empty-method state without rendering the verifier', async () => {
    const previewStart = vi.fn()
    const wrapper = mountDialog({ method: '', methods: [], previewStart })
    await flushPromises()

    expect(previewStart).not.toHaveBeenCalled()
    expect(wrapper.find('[data-test="two-factor-bind-verifier"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('当前账号暂无可用的验证方式')
  })
})
