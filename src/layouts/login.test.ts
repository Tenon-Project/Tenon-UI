import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'

const mocks = vi.hoisted(() => ({
  route: {
    query: {
      redirect: '/screen',
    },
  },
  router: {
    replace: vi.fn().mockResolvedValue(undefined),
    push: vi.fn().mockResolvedValue(undefined),
  },
  loginCurrentUser: vi.fn().mockResolvedValue(undefined),
  refreshCurrentUser: vi.fn().mockResolvedValue(undefined),
  twoFactorState: {
    bound: true,
    methods: [{ id: 'totp', name: 'TOTP' }],
    available_methods: [{ id: 'totp', name: 'TOTP' }],
    preferred_method: 'totp',
  },
  loadLoginMethods: vi.fn().mockResolvedValue(undefined),
  completeTokenLogin: vi.fn().mockResolvedValue(false),
  startLoginMethod: vi.fn(),
  axiosPost: vi.fn(),
  exchangeOAuth2LoginTicketApi: vi.fn(),
  getLoginCaptchaChallengeApi: vi.fn(),
  showWarning: vi.fn(),
  showApiErrorMsg: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => mocks.router,
}))

vi.mock('@/store/userInfo', () => ({
  useUserStore: () => ({}),
}))

vi.mock('@/store/webSiteSetting', () => ({
  useWebsiteSettingStore: () => ({
    serverConfig: {
      webSite_name: 'Tenon',
    },
  }),
}))

vi.mock('@/components/header/ThemeToggle.vue', () => ({
  default: { template: '<button data-test="theme-toggle-stub" type="button" />' },
}))

vi.mock('@/components/header/LanguageToggle.vue', () => ({
  default: { template: '<button data-test="language-toggle-stub" type="button" />' },
}))

vi.mock('@/scripts/hooks/useLoginMethods', () => ({
  useLoginMethods: () => ({
    methods: [],
    loading: false,
    hasLoginMethods: false,
    loadLoginMethods: mocks.loadLoginMethods,
    completeTokenLogin: mocks.completeTokenLogin,
    startLoginMethod: mocks.startLoginMethod,
  }),
}))

vi.mock('@/shared/session/user', () => ({
  loginCurrentUser: (...args: any[]) => mocks.loginCurrentUser(...args),
  refreshCurrentUser: (...args: any[]) => mocks.refreshCurrentUser(...args),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    post: (...args: any[]) => mocks.axiosPost(...args),
  },
}))

vi.mock('@/shared/api/auth', () => ({
  exchangeOAuth2LoginTicketApi: (...args: any[]) => mocks.exchangeOAuth2LoginTicketApi(...args),
  getLoginCaptchaChallengeApi: (...args: any[]) => mocks.getLoginCaptchaChallengeApi(...args),
  getOAuth2TwoFactorStateApi: (ticket: string) => mocks.axiosPost('/api/oauth2/two-factor/state', { ticket }),
  verifyOAuth2TwoFactorApi: (ticket: string, code: string, method: string) => mocks.axiosPost('/api/oauth2/two-factor/verify', { ticket, code, method }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showWarning: (...args: any[]) => mocks.showWarning(...args),
    showApiErrorMsg: (...args: any[]) => mocks.showApiErrorMsg(...args),
  },
}))

const stubs = {
  'v-card': {
    template: '<div class="v-card"><slot /></div>',
  },
  'v-alert': {
    props: ['type'],
    emits: ['click:close'],
    template: '<div class="v-alert" :data-alert-type="type"><slot /></div>',
  },
  'v-form': {
    template: '<form @submit.prevent="$emit(\'submit\', $event)"><slot /></form>',
  },
  'v-text-field': {
    props: ['modelValue', 'errorMessages'],
    emits: ['update:modelValue', 'click:append-inner'],
    template: '<input :value="modelValue ?? \'\'" :data-error="(errorMessages && errorMessages[0]) || \'\'" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-checkbox': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<label><input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" /><slot name="label" /></label>',
  },
  'v-select': {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }}</option></select>',
  },
  'v-otp-input': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input id="login-two-factor" :value="modelValue ?? \'\'" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  TwoFactorVerifier: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input id="login-two-factor" :value="modelValue ?? \'\'" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-btn': {
    props: ['type', 'rounded'],
    template: '<button :type="type || \'button\'" :data-rounded="rounded"><slot /></button>',
  },
  'v-icon': {
    template: '<i><slot /></i>',
  },
  'v-progress-circular': {
    template: '<div />',
  },
  RouterLink: {
    template: '<a><slot /></a>',
  },
}

import LoginPage from './login.vue'

describe('login layout', () => {
  beforeEach(() => {
    mocks.route.query.redirect = '/screen'
    delete (mocks.route.query as Record<string, string>).oauth2_2fa_ticket
    mocks.router.replace.mockClear()
    mocks.router.push.mockClear()
    mocks.loginCurrentUser.mockClear()
    mocks.refreshCurrentUser.mockClear()
    mocks.loadLoginMethods.mockClear()
    mocks.completeTokenLogin.mockClear()
    mocks.startLoginMethod.mockClear()
    mocks.axiosPost.mockReset()
    mocks.exchangeOAuth2LoginTicketApi.mockReset()
    mocks.getLoginCaptchaChallengeApi.mockReset()
    mocks.showWarning.mockClear()
    mocks.showApiErrorMsg.mockClear()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('replaces the login entry when navigating to the redirect target', async () => {
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('secret')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.loginCurrentUser).toHaveBeenCalledWith('admin', 'secret', null, null, '', false)
    expect(mocks.refreshCurrentUser).toHaveBeenCalled()
    expect(mocks.router.replace).toHaveBeenCalledWith('/screen')
    expect(mocks.router.push).not.toHaveBeenCalled()
  })

  it('passes the remember-me choice to the login action', async () => {
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('secret')
    await wrapper.get('input[type="checkbox"]').setValue(true)
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.loginCurrentUser).toHaveBeenCalledWith('admin', 'secret', null, null, '', true)
  })

  it('shows ordinary login failures without rethrowing from submit', async () => {
    mocks.loginCurrentUser.mockRejectedValue({
      response: {
        status: 401,
        data: {
          code: 'AUTH_FAILED',
          message: { key: 'api.auth.invalidCredentials', fallback: '用户名或密码错误' },
        },
      },
    })
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('wrong-password')
    mocks.refreshCurrentUser.mockClear()
    mocks.router.replace.mockClear()
    await expect(wrapper.get('form').trigger('submit')).resolves.toBeUndefined()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.showApiErrorMsg).toHaveBeenCalled()
    expect(mocks.refreshCurrentUser).not.toHaveBeenCalled()
    expect(mocks.router.replace).not.toHaveBeenCalled()
    mocks.loginCurrentUser.mockReset()
    mocks.loginCurrentUser.mockResolvedValue(undefined)
  })

  it('submits the selected two-factor method after a 2FA challenge', async () => {
    mocks.loginCurrentUser
      .mockRejectedValueOnce({ require2FA: true, twoFactor: mocks.twoFactorState })
      .mockResolvedValueOnce(undefined)
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('secret')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-two-factor').setValue('123456')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.loginCurrentUser).toHaveBeenLastCalledWith('admin', 'secret', '123456', null, 'totp', false)
  })

  it('submits a recovery code from the login two-factor challenge', async () => {
    mocks.loginCurrentUser
      .mockRejectedValueOnce({ require2FA: true, twoFactor: mocks.twoFactorState })
      .mockResolvedValueOnce(undefined)
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('secret')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    const recoveryButton = wrapper.findAll('button').find((button) => button.text().includes('twoFactor.recoveryCodes.useRecoveryCode'))
    expect(recoveryButton).toBeTruthy()
    await recoveryButton!.trigger('click')
    await wrapper.get('#login-two-factor').setValue('ABCD-EFGH')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.loginCurrentUser).toHaveBeenLastCalledWith('admin', 'secret', 'ABCD-EFGH', null, 'recovery', false)
  })

  it('exchanges an OAuth2 two-factor login ticket before storing tokens', async () => {
    ;(mocks.route.query as Record<string, string>).oauth2_2fa_ticket = 'pending-ticket'
    mocks.axiosPost.mockImplementation(async (url: string, payload: any) => {
      if (url === '/api/oauth2/two-factor/state') {
        expect(payload).toEqual({ ticket: 'pending-ticket' })
        return {
          data: {
            twoFactor: mocks.twoFactorState,
          },
        }
      }
      if (url === '/api/oauth2/two-factor/verify') {
        expect(payload).toEqual({
          ticket: 'pending-ticket',
          code: '654321',
          method: 'totp',
        })
        return {
          data: {
            login_ticket: 'complete-ticket',
          },
        }
      }
      throw new Error(`unexpected OAuth2 request: ${url}`)
    })
    mocks.exchangeOAuth2LoginTicketApi.mockResolvedValue({
      data: {
        access: 'oauth2.access.token',
        refresh: 'oauth2.refresh.token',
      },
    })

    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.find('#login-account').exists()).toBe(false)
    expect(wrapper.find('#login-password').exists()).toBe(false)
    await wrapper.get('#login-two-factor').setValue('654321')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.exchangeOAuth2LoginTicketApi).toHaveBeenCalledWith('complete-ticket')
    expect(sessionStorage.getItem('accessToken')).toBe('oauth2.access.token')
    expect(sessionStorage.getItem('refreshToken')).toBe('oauth2.refresh.token')
    expect(mocks.refreshCurrentUser).toHaveBeenCalled()
    expect(mocks.router.replace).toHaveBeenCalledWith('/screen')
  })

  it('shows captcha validation failures as login warnings instead of API errors', async () => {
    mocks.loginCurrentUser.mockRejectedValueOnce({
      requireCaptcha: true,
      captcha: { required: true, id: 'captcha-provider', type: 'widget' },
      response: {
        data: {
          code: 'INVALID_CAPTCHA',
          message: { key: 'api.auth.invalidCaptcha', fallback: 'answer mismatch' },
        },
      },
    })
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('secret')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.showWarning).toHaveBeenCalled()
    expect(mocks.showWarning.mock.calls[0][1]).not.toContain('answer mismatch')
    expect(mocks.showApiErrorMsg).not.toHaveBeenCalled()
  })

  it('renders an image captcha challenge and submits its answer', async () => {
    mocks.loginCurrentUser
      .mockRejectedValueOnce({
        requireCaptcha: true,
        captcha: {
          required: true,
          id: 'image-provider',
          type: 'image',
          name: 'Image Captcha',
          image: 'data:image/svg+xml;base64,abc',
          challenge_id: 'challenge-1',
        },
        response: {
          data: {
            code: 'CAPTCHA_REQUIRED',
            message: { key: 'api.auth.captchaRequired', fallback: 'captcha required' },
          },
        },
      })
      .mockResolvedValueOnce(undefined)
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('secret')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(wrapper.get('.captcha-image-button img').attributes('src')).toBe('data:image/svg+xml;base64,abc')

    await wrapper.get('input.captcha-answer').setValue('ABCD')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.loginCurrentUser).toHaveBeenLastCalledWith(
      'admin',
      'secret',
      null,
      {
        provider: 'image-provider',
        token: '',
        challenge_id: 'challenge-1',
        answer: 'ABCD',
      },
      '',
      false,
    )
  })

  it('does not render a captcha panel when the server says it is not required', async () => {
    mocks.getLoginCaptchaChallengeApi.mockResolvedValueOnce({
      data: { requireCaptcha: false },
    })
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('secret')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(wrapper.find('.captcha-panel').exists()).toBe(false)
    // 服务端明确不需要验证码时，登录不应被拦在验证码上。
    expect(mocks.loginCurrentUser).toHaveBeenCalled()
    expect(mocks.showApiErrorMsg).not.toHaveBeenCalled()
  })

  it('does not render an empty captcha panel when the provider is unavailable', async () => {
    mocks.loginCurrentUser.mockRejectedValueOnce({
      requireCaptcha: true,
      captcha: {
        required: true,
        id: 'image-provider',
        type: 'image',
        provider_error: true,
        code: 'CAPTCHA_PROVIDER_ERROR',
      },
      response: {
        status: 500,
        data: {
          code: 'CAPTCHA_PROVIDER_ERROR',
          message: { key: 'api.auth.captchaProviderError', fallback: 'provider unavailable' },
        },
      },
    })
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('secret')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(wrapper.find('.captcha-panel').exists()).toBe(false)
    expect(mocks.showApiErrorMsg).toHaveBeenCalled()
    expect(mocks.showWarning).not.toHaveBeenCalled()
  })

  it('keeps concrete captcha provider renderers out of the login page', () => {
    const source = readFileSync('src/layouts/login.vue', 'utf8')
    expect(source).not.toMatch(/turnstile|hcaptcha|recaptcha|tencent|grecaptcha|TencentCaptcha|traditional/)
  })

  it('renders the split hero capability cards, top-right tools, and non-pill submit button', () => {
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    expect(wrapper.find('[data-test="auth-topbar"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="theme-toggle-stub"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="language-toggle-stub"]').exists()).toBe(true)
    expect(wrapper.find('.auth-brand__name').text()).toBe('Tenon')
    expect(wrapper.findAll('.metric-card')).toHaveLength(3)
    expect(wrapper.find('.auth-card__title').text()).toBe('login.title')
    expect(wrapper.get('.login-submit').attributes('data-rounded')).toBe('lg')
  })

  it('sets field-level validation errors when username or password is missing and clears them on input', async () => {
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('#login-account').attributes('data-error')).toBe('login.validation.usernameRequired')

    await wrapper.get('#login-account').setValue('admin')
    expect(wrapper.get('#login-account').attributes('data-error')).toBe('')

    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('#login-password').attributes('data-error')).toBe('login.validation.passwordRequired')
  })

  it('allows returning from the two-factor step to switch accounts', async () => {
    mocks.loginCurrentUser.mockRejectedValueOnce({ require2FA: true, twoFactor: mocks.twoFactorState })
    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.get('#login-account').setValue('admin')
    await wrapper.get('#login-password').setValue('secret')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(wrapper.find('#login-account').exists()).toBe(false)
    expect(wrapper.get('[data-test="two-factor-account"]').text()).toBe('admin')

    await wrapper.get('[data-test="two-factor-back"]').trigger('click')
    expect(wrapper.find('#login-account').exists()).toBe(true)
    expect((wrapper.get('#login-account').element as HTMLInputElement).value).toBe('admin')
  })

  it('surfaces OAuth2 2FA state errors and lets the user return to standard sign-in', async () => {
    ;(mocks.route.query as Record<string, string>).oauth2_2fa_ticket = 'expired-ticket'
    mocks.axiosPost.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { code: 'INVALID_TICKET', message: { fallback: 'ticket expired' } },
      },
    })

    const wrapper = mount(LoginPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.showApiErrorMsg).toHaveBeenCalled()
    expect(wrapper.find('[data-test="login-alert"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="two-factor-back"]').exists()).toBe(true)

    await wrapper.get('[data-test="two-factor-back"]').trigger('click')
    expect(wrapper.find('#login-account').exists()).toBe(true)
    expect(mocks.router.replace).toHaveBeenCalledWith({ query: { redirect: '/screen' } })
  })

  it('hides the global app bar on login and forgot-password routes and keeps dark theme styling clean', () => {
    const styles = readFileSync('src/styles/LoginPage/login.scss', 'utf8')
    const authManifest = readFileSync('src/modules/auth/manifest.ts', 'utf8')
    expect(styles).toContain('.v-application.v-theme--dark .auth-page')
    expect(styles).not.toContain(':deep(.v-theme--dark)')
    expect(styles).not.toContain('.auth-field :deep(')
    expect(styles).toContain('.auth-field .v-field--focused')
    expect(styles).not.toContain('backdrop-filter')
    expect(authManifest).toMatch(/name:\s*'login'[\s\S]*?hide_app_bar:\s*true/)
    expect(authManifest).toMatch(/name:\s*'forgotPassword'[\s\S]*?hide_app_bar:\s*true/)
  })
})
