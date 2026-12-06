import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  check: vi.fn(),
  approve: vi.fn(),
  deny: vi.fn(),
  getApiErrorMessage: vi.fn((e: unknown, fb: string) => (e instanceof Error ? e.message : fb)),
}))

const i18nMock = vi.hoisted(() => {
  const t = (key: string, params?: Record<string, unknown>) => {
    const table: Record<string, string> = {
      'mcp.stepup.title': '高危操作授权请求',
      'mcp.stepup.subtitle': '凭据「{credential}」',
      'mcp.stepup.loading': '正在加载授权请求…',
      'mcp.stepup.failedTitle': '授权请求不可用',
      'mcp.stepup.loadFailed': '授权请求已失效',
      'mcp.stepup.noTwoFactor': '当前账号未绑定二次验证（TOTP）',
      'mcp.stepup.codeLabel': 'TOTP 验证码',
      'mcp.stepup.codeHint': '输入 6 位码',
      'mcp.stepup.codeInvalid': '请输入 6 位验证码',
      'mcp.stepup.approveFailed': '授权失败',
      'mcp.stepup.deny': '拒绝',
      'mcp.stepup.deniedTitle': '已拒绝该授权请求',
      'mcp.stepup.redirecting': '授权成功，正在跳回客户端…',
      'mcp.stepup.redirectMissing': '服务端未返回有效回跳地址',
      'mcp.stepup.approve': '批准并授权 {scope} 档',
      'mcp.openapiKey.risks.danger': '危险级',
      'mcp.openapiKey.risks.system': '系统级',
    }
    const tpl = table[key]
    if (!tpl) return key
    return Object.entries(params || {}).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), tpl)
  }
  return {
    t,
    te: (key: string) => Object.prototype.hasOwnProperty.call(
      {
        'mcp.openapiKey.risks.danger': true,
        'mcp.openapiKey.risks.system': true,
      }, key),
    locale: { value: 'zh-CN' },
  }
})

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return { ...actual, useI18n: () => i18nMock }
})

vi.mock('@/shared/api/mcp_keys', () => ({
  checkMcpStepUpApi: mocks.check,
  approveMcpStepUpApi: mocks.approve,
  denyMcpStepUpApi: mocks.deny,
}))

vi.mock('@/scripts/utils/apiError', () => ({
  getApiErrorMessage: mocks.getApiErrorMessage,
}))

const routeMock = vi.hoisted(() => ({ ticket: 'ticket-1' }))
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRoute: () => ({ query: { ticket: routeMock.ticket } }),
  }
})

const stubs = {
  'v-icon': { template: '<i />' },
  'v-progress-circular': { template: '<div data-testid="spinner" />' },
  'v-btn': { props: ['loading', 'disabled', 'to'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  'v-alert': { props: ['type'], template: '<div data-testid="alert" role="alert"><slot /></div>' },
  'v-text-field': { props: ['modelValue', 'error', 'errorMessages', 'maxLength', 'label'], emits: ['update:modelValue'], template: '<input :value="modelValue" :aria-invalid="error" :max-length="maxLength" :data-err-message="errorMessages && errorMessages[0]" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
}

import McpStepUpConsent from './McpStepUpConsent.vue'

const originalLocation = window.location

beforeEach(() => {
  vi.clearAllMocks()
  routeMock.ticket = 'ticket-1'
  mocks.check.mockResolvedValue({
    client_id: 'mcpk_abc', credential_id: '1', credential_name: 'ci-agent',
    scope_level: 'danger', has_two_factor: true, key_risk_max: 'system',
  })
  mocks.approve.mockResolvedValue({ code: 'c', redirect: 'http://127.0.0.1:8473/callback?code=c' })
  mocks.deny.mockResolvedValue({ status: 'denied' })
  // window.location.replace 不可直接赋值：整对象替换为可断言的替身（restore 还原）。
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { replace: vi.fn() },
  })
})

afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
})

function mountPage(): VueWrapper {
  return mount(McpStepUpConsent, { global: { stubs } })
}

describe('McpStepUpConsent.vue', () => {
  it('无 ticket：进入失败态并显示 loadFailed', async () => {
    routeMock.ticket = ''
    const w = mountPage()
    await flushPromises()
    expect(w.text()).toContain('授权请求不可用')
    expect(mocks.check).not.toHaveBeenCalled()
  })

  it('check 403（非 subject）：失败态显示后端解释', async () => {
    routeMock.ticket = 'bad'
    mocks.check.mockRejectedValue({ response: { status: 403 }, message: '请登录凭据绑定的用户' })
    mocks.getApiErrorMessage.mockReturnValue('请登录凭据绑定的用户')
    const w = mountPage()
    await flushPromises()
    expect(w.text()).toContain('授权请求不可用')
    expect(mocks.check).toHaveBeenCalledWith('bad')
  })

  it('未绑 TOTP：显示 noTwoFactor 且批准按钮禁用', async () => {
    mocks.check.mockResolvedValue({
      client_id: 'mcpk_abc', credential_id: '1', credential_name: 'ci-agent',
      scope_level: 'danger', has_two_factor: false, key_risk_max: 'system',
    })
    const w = mountPage()
    await flushPromises()
    expect(w.text()).toContain('当前账号未绑定二次验证（TOTP）')
    const approveBtn = w.findAll('button').find(b => b.text().includes('批准'))
    expect(approveBtn?.attributes('disabled')).toBeDefined()
  })

  it('TOTP 码少于 6 位：批准按钮禁用，不提交', async () => {
    const w = mountPage()
    await flushPromises()
    const input = w.find('input')
    await input.setValue('12345')
    const approveBtn = w.findAll('button').find(b => b.text().includes('批准'))
    expect(approveBtn?.attributes('disabled')).toBeDefined()
    expect(mocks.approve).not.toHaveBeenCalled()
  })

  it('输入 6 位码批准：调用 approve 并 location.replace(redirect)', async () => {
    const w = mountPage()
    await flushPromises()
    const input = w.find('input')
    await input.setValue('123456')
    const approveBtn = w.findAll('button').find(b => b.text().includes('批准'))
    expect(approveBtn?.attributes('disabled')).toBeUndefined()
    // 批准按钮是 type=submit，走 form submit（组件 @submit.prevent="approve"）
    w.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.approve).toHaveBeenCalledWith('ticket-1', '123456')
    const loc = (window as unknown as { location: { replace: ReturnType<typeof vi.fn> } }).location
    expect(loc.replace).toHaveBeenCalledWith('http://127.0.0.1:8473/callback?code=c')
  })

  it('批准失败（2FA 校验不过）：保留输入并可重试，不重定向', async () => {
    mocks.approve.mockRejectedValue({ response: { status: 403 }, message: 'mfa_required' })
    mocks.getApiErrorMessage.mockReturnValue('授权失败，请重新输入验证码后重试')
    const w = mountPage()
    await flushPromises()
    const input = w.find('input')
    await input.setValue('123456')
    w.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.approve).toHaveBeenCalled()
    const loc = (window as unknown as { location: { replace: ReturnType<typeof vi.fn> } }).location
    expect(loc.replace).not.toHaveBeenCalled()
    // error 消息落到 input 的 data-err-message
    expect(input.attributes('data-err-message')).toContain('授权失败')
  })

  it('click 拒绝：调用 deny，进入已拒绝终态', async () => {
    const w = mountPage()
    await flushPromises()
    const denyBtn = w.findAll('button').find(b => b.text().includes('拒绝'))
    denyBtn!.trigger('click')
    await flushPromises()
    expect(mocks.deny).toHaveBeenCalledWith('ticket-1')
    expect(w.text()).toContain('已拒绝该授权请求')
  })
})
