import { describe, expect, it } from 'vitest'

import { getRefreshTokenPair, responseSuccess } from './http'

describe('HTTP response interceptor', () => {
  it('passes plugin continuation responses back to the lifecycle UI', () => {
    const payload = {
      status: 0,
      code: 'PLUGIN_SANDBOX_CONFIRMATION_REQUIRED',
      data: { plugin_id: 'network-helper', sandbox_disabled: true },
    }

    expect(responseSuccess({ data: payload } as any)).toBe(payload)
  })

  it('passes dependency enable confirmation responses back to the lifecycle UI', () => {
    const payload = {
      status: 0,
      code: 'PLUGIN_DEPENDENCY_ENABLE_CONFIRMATION_REQUIRED',
      data: { plugin_id: 'example-agent', dependencies: [{ id: 'network-helper' }] },
    }

    expect(responseSuccess({ data: payload } as any)).toBe(payload)
  })

  it('still rejects ordinary API failures', async () => {
    const result = responseSuccess({
      data: {
        status: 0,
        code: 'PLUGIN_DEPENDENCY_MISSING',
        data: { missing_or_disabled_dependencies: ['oauth-provider'] },
      },
    } as any)

    await expect(result).rejects.toThrow()
  })

  it('rejects malformed refresh payloads before retrying a request', () => {
    expect(getRefreshTokenPair({ data: { access: 'valid.access.token' } })).toBeNull()
    expect(getRefreshTokenPair({ data: { access: 'not-a-jwt', refresh: 'valid.refresh.token' } })).toBeNull()
    expect(getRefreshTokenPair({ data: { access: 'valid.access.token', refresh: 'valid.refresh.token' } })).toEqual({
      access: 'valid.access.token',
      refresh: 'valid.refresh.token',
    })
  })
})
