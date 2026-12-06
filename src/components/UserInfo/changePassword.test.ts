import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  showSuccess: vi.fn(),
  showApiError: vi.fn(),
  showApiErrorMsg: vi.fn(),
  formValid: true,
  updatePassword: vi.fn(),
  protectPassword: vi.fn(),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => ({
      'common.actions.saveChanges': '保存修改',
      'userInfo.password.title': '修改密码',
      'userInfo.password.current': '原密码',
      'userInfo.password.new': '新密码',
      'userInfo.password.repeatNew': '重复一次新密码',
      'userInfo.password.messages.changed': '密码修改成功',
      'userInfo.password.messages.changeFailed': '密码修改失败',
      'userInfo.password.validation.minLength': '密码必须大于或等于6个字符',
      'userInfo.password.validation.mismatch': '两次输入的密码不一致',
    }[key] || key),
  }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: mocks.showSuccess,
    showApiError: mocks.showApiError,
    showApiErrorMsg: mocks.showApiErrorMsg,
  },
}))

vi.mock('@/scripts/utils/localConfigUtils', () => ({
  default: {
    load_userinfo: vi.fn(() => ({})),
    load_web_config: vi.fn(() => ({ serverConfig: {} })),
  },
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: {
    showVerifyTwoFactorDialog: vi.fn(async () => '654321'),
  },
}))

vi.mock('@/shared/api/users', () => ({
  updatePasswordApi: (...args: unknown[]) => mocks.updatePassword(...args),
}))

vi.mock('@/scripts/utils/passwordTransport', () => ({
  protectPassword: (...args: unknown[]) => mocks.protectPassword(...args),
}))

import { flushPromises, mount } from '@vue/test-utils'
import ChangePassword from '@/components/UserInfo/changePassword.vue'

const VFormStub = defineComponent({
  setup(_, { slots, expose }) {
    expose({
      validate: vi.fn(async () => ({ valid: mocks.formValid })),
    })
    return () => h('form', {}, slots.default?.())
  },
})

const stubs = {
  'v-card': { template: '<section><slot /></section>', props: ['elevation', 'rounded'] },
  'v-card-title': { template: '<h2><slot /></h2>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<span />', props: ['icon', 'size'] },
  'v-form': VFormStub,
  'v-text-field': {
    template: '<input :value="modelValue" :aria-label="ariaLabel" @input="$emit(\'update:modelValue\', $event.target.value)" />',
    props: ['modelValue', 'ariaLabel', 'rules'],
  },
  'v-alert': { template: '<div role="alert"><slot /></div>', props: ['type', 'variant', 'density'] },
  'v-spacer': { template: '<span />' },
  'v-btn': {
    template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
    props: ['disabled', 'loading', 'color', 'variant', 'size', 'rounded'],
    emits: ['click'],
  },
}

function mountPassword(props: Record<string, unknown> = {}) {
  return mount(ChangePassword, {
    props,
    global: {
      stubs,
      mocks: {
        $t: (key: string) => ({
          'common.actions.saveChanges': '保存修改',
          'userInfo.password.title': '修改密码',
          'userInfo.password.current': '原密码',
          'userInfo.password.new': '新密码',
          'userInfo.password.repeatNew': '重复一次新密码',
        }[key] || key),
      },
    },
  })
}

describe('changePassword', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.formValid = true
    mocks.updatePassword.mockReset()
    mocks.protectPassword.mockReset()
    mocks.updatePassword.mockResolvedValue({ status: 1 })
    mocks.protectPassword
      .mockResolvedValueOnce({ oldEncryptedPassword: 'old-ciphertext' })
      .mockResolvedValueOnce({ newEncryptedPassword: 'new-ciphertext' })
  })

  it('submits password payload after validation', async () => {
    const previewSave = vi.fn(async () => ({ status: 1 }))
    const wrapper = mountPassword({ previewSave })
    await nextTick()

    await wrapper.find('input[aria-label="原密码"]').setValue('oldpass')
    await wrapper.find('input[aria-label="新密码"]').setValue('newpass')
    await wrapper.find('input[aria-label="重复一次新密码"]').setValue('newpass')
    await wrapper.find('[data-test="change-password-save"]').trigger('click')
    await flushPromises()

    expect(previewSave).toHaveBeenCalledWith({ oldPassword: 'oldpass', newPassword: 'newpass', code: '' })
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, '密码修改成功')
  })

  it('requests two factor code when configured', async () => {
    const previewSave = vi.fn(async () => ({ status: 1 }))
    const previewVerify = vi.fn(async () => '123456')
    const wrapper = mountPassword({
      previewSecurity: { enable2FA: true },
      previewVerify,
      previewSave,
    })
    await nextTick()

    await wrapper.find('input[aria-label="原密码"]').setValue('oldpass')
    await wrapper.find('input[aria-label="新密码"]').setValue('newpass')
    await wrapper.find('input[aria-label="重复一次新密码"]').setValue('newpass')
    await wrapper.find('[data-test="change-password-save"]').trigger('click')

    expect(previewVerify).toHaveBeenCalled()
    expect(previewSave).toHaveBeenCalledWith({ oldPassword: 'oldpass', newPassword: 'newpass', code: '123456' })
  })

  it('does not submit when validation fails', async () => {
    mocks.formValid = false
    const previewSave = vi.fn(async () => ({ status: 1 }))
    const wrapper = mountPassword({ previewSave })
    await nextTick()

    await wrapper.find('[data-test="change-password-save"]').trigger('click')

    expect(previewSave).not.toHaveBeenCalled()
  })

  it('uses encrypted password fields for the real password endpoint', async () => {
    const wrapper = mountPassword()
    await nextTick()

    await wrapper.find('input[aria-label="原密码"]').setValue('oldpass')
    await wrapper.find('input[aria-label="新密码"]').setValue('newpass')
    await wrapper.find('input[aria-label="重复一次新密码"]').setValue('newpass')
    await wrapper.find('[data-test="change-password-save"]').trigger('click')
    await flushPromises()

    expect(mocks.protectPassword).toHaveBeenNthCalledWith(1, 'oldpass', 'oldPassword', 'oldEncryptedPassword')
    expect(mocks.protectPassword).toHaveBeenNthCalledWith(2, 'newpass', 'newPassword', 'newEncryptedPassword')
    expect(mocks.updatePassword).toHaveBeenCalledWith({
      oldEncryptedPassword: 'old-ciphertext',
      newEncryptedPassword: 'new-ciphertext',
      code: '',
    })
  })

  it('shows inline error when backend rejects the change', async () => {
    const wrapper = mountPassword({ previewSave: vi.fn(async () => ({ status: 0 })) })
    await nextTick()

    await wrapper.find('input[aria-label="原密码"]').setValue('oldpass')
    await wrapper.find('input[aria-label="新密码"]').setValue('newpass')
    await wrapper.find('input[aria-label="重复一次新密码"]').setValue('newpass')
    await wrapper.find('[data-test="change-password-save"]').trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('密码修改失败')
    expect(mocks.showApiError).toHaveBeenCalled()
  })
})
