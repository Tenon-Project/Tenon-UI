import { describe, expect, it } from 'vitest'
import {
  getTwoFactorMethodsFromState,
  inputLengthForStyle,
  mergeTwoFactorMethod,
  selectTwoFactorMethod,
  selectTwoFactorStyle,
} from './model'
import { parsePluginComponentRef } from './runtime'

describe('two-factor verifier model', () => {
  it('selects verifier styles by scope and preferred id', () => {
    const method = {
      id: 'totp',
      verifier_styles: [
        { id: 'totp.code', component: 'builtin:two-factor-code', style: 'code_input', scopes: ['login'], input: { length: 6 } },
        { id: 'totp.bind', component: 'builtin:two-factor-bind-qrcode', style: 'qr_bind', scopes: ['bind'], input: { length: 8 } },
      ],
      default_verifier_style: 'totp.code',
    }

    expect(selectTwoFactorStyle(method, 'login')?.id).toBe('totp.code')
    expect(selectTwoFactorStyle(method, 'bind')?.id).toBe('totp.bind')
    expect(inputLengthForStyle(selectTwoFactorStyle(method, 'bind'))).toBe(8)
  })

  it('normalizes methods from state and merges bind-start metadata', () => {
    const state = {
      available_methods: [{ id: 'sms', name: 'SMS', verifier_styles: [] }],
    }
    const methods = getTwoFactorMethodsFromState(state)
    const merged = mergeTwoFactorMethod(methods[0], {
      method: 'sms',
      verifier_styles: [{ id: 'sms.code', component: 'plugin:2fa-sms/frontend/SmsCode.vue', style: 'code_input' }],
    })

    expect(methods[0].id).toBe('sms')
    expect(merged?.verifier_styles?.[0].id).toBe('sms.code')
  })

  it('selects only methods that exist in the current list', () => {
    const methods = [
      { id: 'email', name: 'Email' },
      { id: 'totp', name: 'TOTP' },
    ]

    expect(selectTwoFactorMethod(methods, 'totp')?.id).toBe('totp')
    expect(selectTwoFactorMethod(methods, 'missing')?.id).toBe('email')
    expect(selectTwoFactorMethod([], 'totp')).toBeNull()
  })

  it('parses plugin component references', () => {
    expect(parsePluginComponentRef('plugin:2fa-sms/frontend/SmsCode.vue')).toEqual({
      pluginId: '2fa-sms',
      componentPath: 'frontend/SmsCode.vue',
    })
    expect(parsePluginComponentRef('builtin:two-factor-code')).toBeNull()
  })
})
