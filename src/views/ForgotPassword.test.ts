import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  routeQuery: {} as Record<string, string>,
  routerReplace: vi.fn(),
  getCaptcha: vi.fn(),
  requestReset: vi.fn(),
  resetPassword: vi.fn(),
  showWarning: vi.fn(),
  showSuccess: vi.fn(),
  showApiErrorMsg: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.routeQuery }),
  useRouter: () => ({ replace: mocks.routerReplace }),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

vi.mock('@/shared/api/auth', () => ({
  getLoginCaptchaChallengeApi: (...args: any[]) => mocks.getCaptcha(...args),
  requestPasswordResetApi: (...args: any[]) => mocks.requestReset(...args),
  resetForgotPasswordApi: (...args: any[]) => mocks.resetPassword(...args),
}))

vi.mock('@/shared/captcha/renderer', () => ({
  getCaptchaRenderer: () => null,
  renderCaptchaChallenge: vi.fn(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showWarning: (...args: any[]) => mocks.showWarning(...args),
    showSuccess: (...args: any[]) => mocks.showSuccess(...args),
    showApiErrorMsg: (...args: any[]) => mocks.showApiErrorMsg(...args),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  getApiErrorMessage: (error: unknown) => error,
}))

import ForgotPassword from './ForgotPassword.vue'

const stubs = {
  AuthWorkbenchShell: {
    props: ['title', 'description'],
    template: '<div class="auth-workbench-stub"><h2>{{ title }}</h2><slot /><slot name="footer" /></div>',
  },
  'v-alert': { template: '<div class="v-alert"><slot /></div>' },
  'v-btn': { template: '<button><slot /></button>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-form': { template: '<form><slot /></form>' },
  'v-icon': { template: '<span />' },
  'v-text-field': { template: '<input />' },
}

function mountPage(query: Record<string, string> = {}) {
  mocks.routeQuery = query
  return shallowMount(ForgotPassword, {
    global: {
      stubs,
      mocks: { $t: (key: string) => key },
    },
  })
}

describe('ForgotPassword', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.routeQuery = {}
    mocks.getCaptcha.mockResolvedValue({ data: { required: false } })
    mocks.requestReset.mockResolvedValue({ data: {} })
    mocks.resetPassword.mockResolvedValue({ data: {} })
  })

  it('switches to reset mode after submitting a reset request', async () => {
    const wrapper = mountPage()
    ;(wrapper.vm as any).realName = '张三'
    ;(wrapper.vm as any).email = 'zhangsan@example.com'

    await (wrapper.vm as any).submit()

    expect(mocks.requestReset).toHaveBeenCalledWith('张三', 'zhangsan@example.com', {})
    expect((wrapper.vm as any).mode).toBe('reset')
  })

  it('does not hydrate reset credentials from the browser URL and removes them', async () => {
    const wrapper = mountPage({ mode: 'reset', username: 'zhangsan', code: '123456' })
    expect((wrapper.vm as any).username).toBe('')
    expect((wrapper.vm as any).code).toBe('')
    expect(mocks.routerReplace).toHaveBeenCalledWith({ query: { mode: 'reset' } })

    ;(wrapper.vm as any).newPassword = 'NewPass123'
    ;(wrapper.vm as any).confirmPassword = 'NewPass123'

    await (wrapper.vm as any).submit()

    expect(mocks.getCaptcha).not.toHaveBeenCalled()
    expect(mocks.resetPassword).not.toHaveBeenCalled()
    expect(mocks.showWarning).toHaveBeenCalledWith(null, 'passwordReset.validation.usernameRequired')
  })

  it('blocks reset when confirmation password does not match', async () => {
    const wrapper = mountPage({ mode: 'reset', username: 'zhangsan', code: '123456' })
    ;(wrapper.vm as any).username = 'zhangsan'
    ;(wrapper.vm as any).code = '123456'
    ;(wrapper.vm as any).newPassword = 'NewPass123'
    ;(wrapper.vm as any).confirmPassword = 'OtherPass123'

    await (wrapper.vm as any).submit()

    expect(mocks.resetPassword).not.toHaveBeenCalled()
    expect((wrapper.vm as any).fieldErrors.confirmPassword).toBe('passwordReset.validation.passwordMismatch')
    expect(mocks.showWarning).toHaveBeenCalledWith(null, 'passwordReset.validation.passwordMismatch')
  })

  it('switches between request and reset tabs and clears stale field errors', async () => {
    const wrapper = mountPage()
    await (wrapper.vm as any).submit()
    expect((wrapper.vm as any).fieldErrors.realName).toBe('passwordReset.validation.realNameRequired')

    await wrapper.get('[data-test="forgot-mode-reset"]').trigger('click')
    expect((wrapper.vm as any).mode).toBe('reset')
    expect((wrapper.vm as any).fieldErrors.realName).toBe('')
  })

  it('resets captcha state instead of rendering an empty captcha panel when provider fails', async () => {
    mocks.getCaptcha.mockResolvedValueOnce({
      data: {
        required: true,
        id: 'image-provider',
        provider_error: true,
        code: 'CAPTCHA_PROVIDER_ERROR',
      },
    })
    const wrapper = mountPage()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect((wrapper.vm as any).captcha.required).toBe(false)
    expect(wrapper.find('.forgot-password__captcha-panel').exists()).toBe(false)
  })

  it('does not render a captcha panel when the server says it is not required', async () => {
    mocks.getCaptcha.mockResolvedValueOnce({
      data: { requireCaptcha: false },
    })
    const wrapper = mountPage()
    await new Promise((resolve) => setTimeout(resolve, 0))

    // 服务端明确无需验证码时必须清空状态，否则页面会渲染一个无图无输入框的
    // 空面板并把提交拦死。
    expect((wrapper.vm as any).captcha.required).toBe(false)
    expect(wrapper.find('.forgot-password__captcha-panel').exists()).toBe(false)
  })
})
