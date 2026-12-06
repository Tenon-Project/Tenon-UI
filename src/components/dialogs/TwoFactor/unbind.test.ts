import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UnbindTwoFactor from './unbind.vue'

const apiMocks = vi.hoisted(() => ({
  confirmCode: vi.fn(),
  confirmEmailCode: vi.fn(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

vi.mock('@/shared/api/two_factor', () => ({
  default: {
    unbind: class {
      confirmCode = apiMocks.confirmCode
      confirmEmailCode = apiMocks.confirmEmailCode
    },
  },
}))

const methods = [
  {
    id: 'totp',
    name: '身份验证器',
    default_verifier_style: 'totp.code.inline',
    verifier_styles: [
      {
        id: 'totp.code.inline',
        style: 'code_input',
        component: 'builtin:two-factor-code',
        scopes: ['unbind'],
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
        scopes: ['unbind'],
        input: { length: 6 },
        challenge: {
          required: true,
          action_label: '重新发送',
        },
      },
    ],
  },
]

const verifierStub = {
  props: ['modelValue', 'method', 'error', 'errorMessage', 'disabled', 'loading'],
  emits: ['update:modelValue', 'complete', 'submit'],
  template: `
    <div data-test="embedded-two-factor" :data-method="method?.id">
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

function mountDialog(props: Record<string, unknown> = {}) {
  return mount(UnbindTwoFactor, {
    props: {
      flag: true,
      inputLen: 6,
      method: 'totp',
      methods,
      previewConfirm: vi.fn(async () => ({ data: {} })),
      ...props,
    },
    global: {
      mocks: {
        $t: (key: string) => {
          const messages: Record<string, string> = {
            'common.feedback.operationFailed': '操作失败',
            'twoFactor.actions.verify': '验证',
            'twoFactor.check.methodLabel': '验证方式',
            'twoFactor.check.noMethod': '当前账号暂无可用的验证方式',
            'twoFactor.check.verifyFailed': '验证未通过，请重新输入',
            'twoFactor.unbind.title': '操作验证',
            'twoFactor.unbind.subtitle': '请选择已绑定方式并输入验证码，确认解除绑定。',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('UnbindTwoFactor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    apiMocks.confirmCode.mockResolvedValue({ data: {} })
    apiMocks.confirmEmailCode.mockResolvedValue({ data: {} })
  })

  it('uses the embedded verifier and waits for explicit verification', async () => {
    const previewConfirm = vi.fn(async () => ({ data: {} }))
    const wrapper = mountDialog({ previewConfirm })
    await flushPromises()

    expect(wrapper.find('[data-test="two-factor-unbind-verifier"]').exists()).toBe(true)
    await wrapper.find('[data-test="two-factor-code"]').setValue('123456')
    await flushPromises()

    expect(previewConfirm).not.toHaveBeenCalled()

    await wrapper.find('[data-test="two-factor-unbind-submit"]').trigger('click')
    await flushPromises()

    expect(previewConfirm).toHaveBeenCalledWith('123456', 'totp')
    expect(wrapper.emitted('success')).toHaveLength(1)
  })

  it('resets the embedded verifier when the selected method changes', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    await wrapper.find('[data-test="two-factor-code"]').setValue('123456')
    await wrapper.find('[data-test="method-select"]').setValue('email')
    await flushPromises()

    expect(wrapper.find('[data-test="two-factor-unbind-verifier"]').attributes('data-method')).toBe('email')
    expect((wrapper.find('[data-test="two-factor-code"]').element as HTMLInputElement).value).toBe('')
  })

  it('keeps the dialog open and shows verifier error text when verification fails', async () => {
    const previewConfirm = vi.fn(async () => {
      throw new Error('invalid')
    })
    const wrapper = mountDialog({ previewConfirm })
    await flushPromises()

    await wrapper.find('[data-test="two-factor-code"]').setValue('000000')
    await wrapper.find('[data-test="two-factor-unbind-submit"]').trigger('click')
    await flushPromises()

    expect(previewConfirm).toHaveBeenCalledWith('000000', 'totp')
    expect(wrapper.text()).toContain('验证未通过，请重新输入')
    expect(wrapper.emitted('success')).toBeUndefined()
  })

  it('shows an empty-method state without rendering the verifier', async () => {
    const wrapper = mountDialog({ method: '', methods: [] })
    await flushPromises()

    expect(wrapper.find('[data-test="two-factor-unbind-verifier"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('当前账号暂无可用的验证方式')
  })

  it('uses confirmEmailCode for email unbind methods', async () => {
    const wrapper = mountDialog({ method: 'email', previewConfirm: null })
    await flushPromises()

    await wrapper.find('[data-test="two-factor-code"]').setValue('654321')
    await wrapper.find('[data-test="two-factor-unbind-submit"]').trigger('click')
    await flushPromises()

    expect(apiMocks.confirmEmailCode).toHaveBeenCalledWith('654321', 'email')
    expect(apiMocks.confirmCode).not.toHaveBeenCalled()
    expect(wrapper.emitted('success')).toHaveLength(1)
  })

  it('uses normal confirmCode for authenticator unbind methods', async () => {
    const wrapper = mountDialog({ method: 'totp', previewConfirm: null })
    await flushPromises()

    await wrapper.find('[data-test="two-factor-code"]').setValue('123456')
    await wrapper.find('[data-test="two-factor-unbind-submit"]').trigger('click')
    await flushPromises()

    expect(apiMocks.confirmCode).toHaveBeenCalledWith('123456', 'totp')
    expect(apiMocks.confirmEmailCode).not.toHaveBeenCalled()
    expect(wrapper.emitted('success')).toHaveLength(1)
  })
})
