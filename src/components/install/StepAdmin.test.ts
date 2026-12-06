import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import StepAdmin from './StepAdmin.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VForm: { template: '<form><slot /></form>' },
  VIcon: { props: ['icon'], template: '<i :data-icon="icon" />' },
  VProgressLinear: { props: ['modelValue'], template: '<span data-test="strength" :data-value="modelValue" />' },
  VTextField: {
    props: ['modelValue', 'placeholder'],
    emits: ['update:modelValue'],
    template: '<input :placeholder="placeholder" :value="modelValue || ``" @input="$emit(`update:modelValue`, $event.target.value)" />',
  },
}

function mountStep(props: Record<string, unknown> = {}) {
  return mount(StepAdmin, {
    props,
    global: {
      mocks: {
        $t: (key: string) => {
          const messages: Record<string, string> = {
            'common.validation.required': '必填',
            'common.validation.checkInput': '请检查输入',
            'install.admin.title': '管理员账户',
            'install.admin.username': '用户名',
            'install.admin.realName': '真实姓名',
            'install.admin.email': '邮箱',
            'install.admin.password': '密码',
            'install.admin.confirmPassword': '确认密码',
            'install.admin.passwordStrength': '密码强度：',
            'install.admin.placeholders.username': '请输入用户名',
            'install.admin.placeholders.realName': '请输入真实姓名',
            'install.admin.placeholders.email': '请输入邮箱',
            'install.admin.placeholders.password': '请输入密码',
            'install.admin.placeholders.confirmPassword': '请再次输入密码',
            'install.admin.strength.weak': '弱',
            'install.admin.strength.medium': '中',
            'install.admin.strength.strong': '强',
            'install.admin.validation.username': '用户名格式错误',
            'install.admin.validation.passwordLength': '密码至少6个字符',
            'install.admin.validation.passwordLetter': '密码需包含字母',
            'install.admin.validation.passwordNumber': '密码需包含数字',
            'install.admin.validation.passwordMismatch': '两次输入的密码不一致',
            'install.admin.validation.email': '邮箱格式不正确',
            'install.admin.validation.realNameLength': '真实姓名不能超过50个字符',
            'install.admin.validation.realNameIllegal': '真实姓名包含非法字符',
            'install.admin.validation.validateFailed': '校验失败',
            'install.admin.validation.requestFailed': '校验请求失败',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('StepAdmin', () => {
  it('renders the administrator fields with external labels and placeholders', () => {
    const wrapper = mountStep()

    expect(wrapper.text()).toContain('管理员账户')
    expect(wrapper.find('input[placeholder="请输入用户名"]').exists()).toBe(true)
    expect(wrapper.find('input[placeholder="请输入真实姓名"]').exists()).toBe(true)
    expect(wrapper.find('input[placeholder="请输入邮箱"]').exists()).toBe(true)
  })

  it('keeps the validate payload used by the install flow', async () => {
    const adminValidator = vi.fn(async () => ({ status: 1 }))
    const wrapper = mountStep({ adminValidator })
    wrapper.vm.validateForm = vi.fn(async () => true)
    Object.assign(wrapper.vm.form, {
      username: 'admin',
      real_name: '系统管理员',
      email: 'admin@example.com',
      password: 'Admin123',
      confirm_password: 'Admin123',
    })

    const result = await wrapper.vm.validate() as any

    expect(adminValidator).toHaveBeenCalledWith(wrapper.vm.form)
    expect(result).toEqual({
      valid: true,
      data: {
        username: 'admin',
        real_name: '系统管理员',
        email: 'admin@example.com',
        password: 'Admin123',
        confirm_password: 'Admin123',
      },
    })
  })

  it('returns a form validation error before calling the API', async () => {
    const adminValidator = vi.fn()
    const wrapper = mountStep({ adminValidator })
    wrapper.vm.validateForm = vi.fn(async () => false)

    const result = await wrapper.vm.validate()

    expect(adminValidator).not.toHaveBeenCalled()
    expect(result.valid).toBe(false)
    expect(result.error).toBe('请检查输入')
  })

  it('reports backend validation failure without changing local form data', async () => {
    const wrapper = mountStep({
      adminValidator: vi.fn(async () => ({ status: 0, msg: '管理员账号校验失败' })),
    })
    wrapper.vm.validateForm = vi.fn(async () => true)
    Object.assign(wrapper.vm.form, {
      username: 'admin',
      real_name: '系统管理员',
      email: 'admin@example.com',
      password: 'Admin123',
      confirm_password: 'Admin123',
    })

    const result = await wrapper.vm.validate()

    expect(result.valid).toBe(false)
    expect(result.error).toBe('Validation failed')
    expect(result.error).not.toContain('管理员账号校验失败')
    expect(wrapper.vm.form.username).toBe('admin')
  })
})
