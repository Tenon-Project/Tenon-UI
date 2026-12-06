import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import StepSiteSecurity from './StepSiteSecurity.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VForm: { template: '<form><slot /></form>' },
  VDivider: { template: '<hr />' },
  VIcon: { props: ['icon'], template: '<i :data-icon="icon" />' },
  VSlider: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input type="range" :value="modelValue" @input="$emit(`update:modelValue`, Number($event.target.value))" />',
  },
  VSwitch: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input type="checkbox" :checked="modelValue" @change="$emit(`update:modelValue`, $event.target.checked)" />',
  },
  VTextField: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input :value="modelValue || ``" @input="$emit(`update:modelValue`, $event.target.value)" />',
  },
  VSelect: {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template: '<select :value="modelValue" @change="$emit(`update:modelValue`, $event.target.value)"><option v-for="item in items" :key="item.value" :value="item.value">{{ item.title }}</option></select>',
  },
}

function mountStep() {
  return mount(StepSiteSecurity, {
    global: {
      mocks: {
        $t: (key: string, params?: Record<string, string>) => {
          const messages: Record<string, string> = {
            'common.validation.required': '必填',
            'common.validation.checkInput': '请检查输入',
            'install.security.title': '站点与安全',
            'install.security.siteInfo': '站点信息',
            'install.security.siteName': '站点名称',
            'install.security.siteUrl': '站点URL（可选）',
            'install.security.siteUrlHint': '用于邮件中的链接地址',
            'install.security.securitySettings': '安全设置',
            'install.security.passwordLevel': `密码安全等级：${params?.level || ''}`,
            'install.security.forceTwoFactor': '强制绑定二次验证',
            'install.security.loginErrorLimit': '登录失败限制 (次)',
            'install.security.loginExpiry': '限制时长 (分)',
            'install.security.passwordLevelTicks.none': '无限制',
            'install.security.passwordLevelTicks.weak': '弱',
            'install.security.passwordLevelTicks.medium': '中',
            'install.security.passwordLevelTicks.strong': '强',
            'install.security.passwordLevelDesc.1': '仅限制长度 6-16位',
            'install.security.passwordLevelDesc.2': '数字+英文 6-16位',
            'install.security.passwordLevelDesc.3': '数字+英文大小写 8-20位',
            'install.security.passwordLevelDesc.4': '含特殊符号 8-20位',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('StepSiteSecurity', () => {
  it('renders site and security sections with current defaults', () => {
    const wrapper = mountStep()

    expect(wrapper.text()).toContain('站点与安全')
    expect(wrapper.text()).toContain('站点信息')
    expect(wrapper.text()).toContain('安全设置')
    expect(wrapper.findAll('hr')).toHaveLength(1)
    expect(wrapper.vm.site.website_name).toBe('Tenon')
    expect(wrapper.vm.site.guard_preset).toBe('personal')
    expect(wrapper.vm.security.password_level).toBe(2)
  })

  it('keeps the install flow payload shape', async () => {
    const wrapper = mountStep()
    wrapper.vm.validateForm = vi.fn(async () => true)
    Object.assign(wrapper.vm.site, {
      website_name: 'Tenon',
      website_url: 'https://server.example.com',
      guard_preset: 'standard',
    })
    Object.assign(wrapper.vm.security, {
      password_level: 4,
      force_two_factor_bind: true,
      login_error_count: 8,
      login_expiry: 30,
    })

    const result = await wrapper.vm.validate() as any

    expect(result).toEqual({
      valid: true,
      data: {
        site: {
          website_name: 'Tenon',
          website_url: 'https://server.example.com',
          guard_preset: 'standard',
        },
        security: {
          password_level: 4,
          force_two_factor_bind: true,
          login_error_count: 8,
          login_expiry: 30,
        },
      },
    })
  })

  it('returns a validation error when the form is invalid', async () => {
    const wrapper = mountStep()
    wrapper.vm.validateForm = vi.fn(async () => false)

    const result = await wrapper.vm.validate()

    expect(result.valid).toBe(false)
    expect(result.error).toBe('请检查输入')
  })
})
