import { describe, expect, it, vi } from 'vitest'

vi.mock('@/i18n', () => ({
  i18n: {
    global: {
      t: (key: string) => key,
      te: () => false,
    },
  },
}))

import { getApiErrorMessage } from './apiError'

describe('getApiErrorMessage', () => {
  it('uses the supplied generic fallback rather than raw backend diagnostics', () => {
    expect(getApiErrorMessage({
      response: { data: { message: '/srv/private/key.pem: database timeout', detail: 'SELECT * FROM secrets' } },
    }, 'operation.failed')).toBe('operation.failed')
  })
})
