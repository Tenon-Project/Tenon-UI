import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import InitUserInfo from './edit_info.vue'

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiError: vi.fn(),
    showSuccess: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  getApiErrorMessage: vi.fn(() => '验证码错误'),
}))

const stubs = {
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VAlert: { template: '<div><slot /></div>' },
  VIcon: { template: '<i />' },
  VProgressLinear: { props: ['modelValue'], template: '<span data-test="strength-bar" :data-value="modelValue" />' },
  VTextField: {
    inheritAttrs: false,
    props: ['modelValue', 'errorMessages'],
    emits: ['update:modelValue'],
    template: `
      <div>
        <input
          :data-test="$attrs['data-test']"
          :value="modelValue || ''"
          @input="$emit('update:modelValue', $event.target.value)"
        >
        <small v-if="errorMessages && errorMessages.length">{{ errorMessages[0] }}</small>
      </div>`,
  },
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
}

function mountForm(props: Record<string, unknown> = {}) {
  return mount(InitUserInfo, {
    props: {
      initialUserName: 'admin',
      initialEmail: 'admin@example.com',
      emailConfiguredOverride: true,
      ...props,
    },
    global: {
      mocks: {
        $user: {
          userName: 'admin',
          email: 'admin@example.com',
        },
        $web_config: {
          serverConfig: {
            email_configured: true,
          },
        },
        $t: (key: string, params?: Record<string, unknown>) => {
          const messages: Record<string, string> = {
            'common.fields.password': '密码',
            'common.feedback.operationFailed': '操作失败',
            'twoFactor.actions.sendCode': '发送验证码',
            'twoFactor.cooldown': `冷却中（${params?.seconds || 0}s）`,
            'twoFactor.fields.code': '验证码',
            'twoFactor.messages.emailSent': '发送成功，请检查您的邮箱',
            'userInfo.basic.fields.email': '电子邮箱',
            'userInfo.basic.fields.username': '用户名',
            'userInfo.init.emailNotConfigured': '未配置邮箱',
            'userInfo.init.fields.confirmPassword': '确认密码',
            'userInfo.init.title': '初始化用户',
            'userInfo.init.validation.emailInvalid': '电子邮箱格式不正确，请检查后重试',
            'userInfo.init.validation.passwordRequired': '两次密码均不能为空',
            'userInfo.init.validation.usernameRequired': '用户名未填写',
            'userInfo.init.validation.verifyCodeRequired': '未输入验证码',
            'userInfo.password.validation.mismatch': '两次输入的密码不一致',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

async function fillValidFields(wrapper: ReturnType<typeof mountForm>) {
  await wrapper.find('[data-test="init-user-password"]').setValue('secret123')
  await wrapper.find('[data-test="init-user-password-confirm"]').setValue('secret123')
  await wrapper.find('[data-test="init-user-verify-code"]').setValue('654321')
}

describe('InitUserInfo', () => {
  it('submits the existing initialization payload after local validation passes', async () => {
    const saveUserInfo = vi.fn(async () => ({ data: { ok: true } }))
    const wrapper = mountForm({ saveUserInfo })

    await fillValidFields(wrapper)
    await wrapper.vm.submit()
    await flushPromises()

    expect(saveUserInfo).toHaveBeenCalledWith({
      user_name: 'admin',
      email: 'admin@example.com',
      password: 'secret123',
      verify_code: '654321',
    })
  })

  it('keeps validation local and does not call submit API for incomplete values', async () => {
    const saveUserInfo = vi.fn(async () => ({ data: { ok: true } }))
    const wrapper = mountForm({
      initialUserName: '',
      initialEmail: 'admin@example.com',
      saveUserInfo,
    })

    expect(wrapper.vm.submit()).toBeUndefined()
    await flushPromises()

    expect(saveUserInfo).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('用户名未填写')
    expect(wrapper.text()).toContain('两次密码均不能为空')
    expect(wrapper.text()).toContain('未输入验证码')
  })

  it('uses the injected email-code sender and starts cooldown from the API response', async () => {
    const sendEmailCode = vi.fn(async () => ({ data: { interval: 60 } }))
    const wrapper = mountForm({ sendEmailCode })

    await wrapper.find('[data-test="init-user-send-code"]').trigger('click')
    await flushPromises()

    expect(sendEmailCode).toHaveBeenCalledWith({ email: 'admin@example.com' })
    expect(wrapper.text()).toContain('冷却中（60s）')
  })

  it('maps submit API verification failures to the verification field', async () => {
    const error = {
      response: {
        data: {
          code: 'api.twoFactor.codeIncorrect',
        },
      },
    }
    const saveUserInfo = vi.fn(async () => {
      throw error
    })
    const wrapper = mountForm({ saveUserInfo })

    await fillValidFields(wrapper)
    await expect(wrapper.vm.submit()).rejects.toBe(error)
    await flushPromises()

    expect(wrapper.text()).toContain('验证码错误')
  })

  it('hides the verification code row when email is not configured', () => {
    const wrapper = mountForm({ emailConfiguredOverride: false })

    expect(wrapper.find('[data-test="init-user-email-not-configured"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="init-user-verify-code"]').exists()).toBe(false)
  })
})
