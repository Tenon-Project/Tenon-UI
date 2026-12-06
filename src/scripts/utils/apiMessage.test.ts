import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/i18n', () => {
  const messages: Record<string, string> = {
    'api.auth.tokenExpired': 'Token expired',
    'api.auth.tokenMissing': 'Token missing',
    'api.auth.captchaRequired': 'Complete captcha verification first',
    'api.auth.invalidCaptcha': 'Captcha verification failed',
    'api.TOKEN_EXPIRED': 'Token expired (code)',
    'common.feedback.operationFailed': 'Operation failed',
    'api.plugin.dependencyMissing': 'Missing dependencies: {dependencies}',
    'api.containerImage.importFailed': 'Public pull failed: {detail}',
  }
  return {
    i18n: {
      global: {
        t: (key: string, params?: Record<string, any>) => {
          let msg = messages[key] || key
          if (params) {
            Object.entries(params).forEach(([k, v]) => {
              msg = msg.replace(`{${k}}`, String(v))
            })
          }
          return msg
        },
        te: (key: string) => key in messages,
      },
    },
  }
})

const { getApiMessage, resolveI18nText } = await import('./apiMessage')

describe('getApiMessage', () => {
  it('returns translated message from message.key', () => {
    const result = getApiMessage({ message: { key: 'api.auth.tokenExpired' } })
    expect(result).toBe('Token expired')
  })

  it('returns translated message from code via CODE_KEY_MAP', () => {
    const result = getApiMessage({ code: 'TOKEN_EXPIRED' })
    expect(result).toBe('Token expired')
  })

  it('uses localized captcha code instead of raw provider diagnostics', () => {
    const result = getApiMessage({
      code: 'INVALID_CAPTCHA',
      message: { fallback: 'answer mismatch' },
    })
    expect(result).toBe('Captcha verification failed')
  })

  it('returns translated message from unmapped code', () => {
    const result = getApiMessage({ code: 'UNKNOWN_CODE' })
    expect(result).not.toBe('')
  })

  it('does not expose an unrecognized server fallback string', () => {
    const result = getApiMessage({
      message: { fallback: 'Custom fallback message' },
    })
    expect(result).toBe('Operation failed')
  })

  it('does not expose a raw string message when no stable error key is present', () => {
    const result = getApiMessage({ message: 'Raw error occurred' })
    expect(result).toBe('Operation failed')
  })

  it('does not expose nested raw payload messages', () => {
    const result = getApiMessage({
      response: { data: { message: 'Nested error' } },
    })
    expect(result).toBe('Operation failed')
  })

  it('ignores object message keys that are not strings', () => {
    const result = getApiMessage({
      status: false,
      message: { key: { unexpected: true }, fallback: 'Upload failed' },
    })
    expect(result).toBe('Operation failed')
  })

  it('handles payload.data wrapper', () => {
    const result = getApiMessage({
      data: { message: 'Data message', code: 'SOME_CODE' },
    })
    expect(result).toBe('Operation failed')
  })

  it('returns fallback when data is missing', () => {
    const result = getApiMessage(null)
    expect(result).toBe('Operation failed')
  })

  it('returns custom fallback parameter when provided', () => {
    const result = getApiMessage({}, 'custom.fallback')
    expect(result).toBe('custom.fallback')
  })

  it('does not expose detail when message and code are missing', () => {
    const result = getApiMessage({ detail: 'Some detail info' })
    expect(result).toBe('Operation failed')
  })

  it('passes message params to translation', () => {
    const result = getApiMessage({
      status: false,
      code: 'PLUGIN_DEPENDENCY_MISSING',
      message: { key: 'api.plugin.dependencyMissing', params: { dependencies: 'pkg1, pkg2' } },
    })
    expect(result).toContain('pkg1, pkg2')
  })

  it('supports legacy msgKey/msgParams/msg payloads', () => {
    const result = getApiMessage({
      msgKey: 'api.containerImage.importFailed',
      msgParams: { detail: 'docker hub limit' },
      msg: 'fallback detail',
    })
    expect(result).toBe('Public pull failed: docker hub limit')
  })

  it('resolves stringified i18n text payloads', () => {
    const result = resolveI18nText('{"key":"config.base.website_url.hint","fallback":"系统访问地址，如 https://panel.example.com"}')
    expect(result).toBe('系统访问地址，如 https://panel.example.com')
  })

  it('keeps non-i18n json strings unchanged', () => {
    const result = resolveI18nText('{"foo":"bar"}')
    expect(result).toBe('{"foo":"bar"}')
  })
})
