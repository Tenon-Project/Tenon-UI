import { describe, expect, it, vi } from 'vitest'

const get = vi.fn()

vi.mock('@/shared/api/http', () => ({
  default: { get: (...args: unknown[]) => get(...args) },
}))

import { guardPresets, guardRequests, guardRuntimeSettings } from './guard'

describe('guard API unwrap', () => {
  it('accepts the interceptor-unwrapped envelope', async () => {
    get.mockResolvedValueOnce({ status: 1, data: { current: 'personal', items: [] } })

    await expect(guardPresets()).resolves.toEqual({ current: 'personal', items: [] })
  })

  it('accepts a raw axios response with the envelope', async () => {
    get.mockResolvedValueOnce({ data: { status: 1, data: { items: [], total: 0, page: 1, page_size: 20 } } })

    await expect(guardRequests({ box: 'inbox' })).resolves.toEqual({
      items: [], total: 0, page: 1, page_size: 20,
    })
  })

  it('returns empty payload when the response has no data', async () => {
    get.mockResolvedValueOnce({})

    await expect(guardRuntimeSettings()).resolves.toEqual({})
  })
})
