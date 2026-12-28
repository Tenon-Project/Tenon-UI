import { describe, expect, it, vi } from 'vitest'
import axios from '@/shared/api/http'
import packageProxyApi from './package_proxy'

vi.mock('@/shared/api/http', () => ({ default: { get: vi.fn() } }))

describe('package proxy pagination', () => {
  it('sends the canonical pageSize parameter', () => {
    const signal = new AbortController().signal
    packageProxyApi.artifacts('numpy', 2, 37, signal)
    expect(axios.get).toHaveBeenCalledWith('/api/package-proxy/artifacts', {
      params: { q: 'numpy', page: 2, pageSize: 37 },
      signal,
    })
  })
})
