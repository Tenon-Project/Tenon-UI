import { describe, expect, it, vi } from 'vitest'
import { fetchCacheFilePage } from './cacheFilePagination'

function fixture(count: number) {
  const list = Array.from({ length: count }, (_, i) => i + 1)
  const fetch = vi.fn(async (page: number, size: number) => list.slice((page - 1) * size, page * size))
  return { list, fetch }
}

describe('cache file array API pagination', () => {
  it('does not offer a seventh page for exactly 120 files', async () => {
    const { fetch } = fixture(120)
    const sixth = await fetchCacheFilePage(6, fetch)
    expect(sixth.rows).toHaveLength(20)
    expect(sixth.hasMore).toBe(false)
    expect(fetch.mock.calls).toEqual([[6, 20], [121, 1]])
    expect((await fetchCacheFilePage(5, fetch)).hasMore).toBe(true)
  })
  it('uses no extra probe for a short page or zero results', async () => {
    const { fetch } = fixture(119)
    expect(await fetchCacheFilePage(6, fetch)).toMatchObject({ page: 6, hasMore: false })
    expect(fetch.mock.calls).toEqual([[6, 20]])
    const zero = fixture(0)
    expect(await fetchCacheFilePage(1, zero.fetch)).toEqual({ page: 1, rows: [], hasMore: false })
    expect(zero.fetch.mock.calls).toEqual([[1, 20]])
  })
  it('recovers the actual last valid page after deletion or cleanup without a linear scan', async () => {
    const { list, fetch } = fixture(120)
    list.splice(61)
    const result = await fetchCacheFilePage(6, fetch)
    expect(result).toEqual({ page: 4, rows: [61], hasMore: false })
    expect(fetch.mock.calls.length).toBeLessThan(7)
  })
  it('recovers from old out-of-range pages and fully emptied caches', async () => {
    const full = fixture(120)
    expect(await fetchCacheFilePage(7, full.fetch)).toMatchObject({ page: 6, hasMore: false })
    const zero = fixture(0)
    expect(await fetchCacheFilePage(10000, zero.fetch)).toEqual({ page: 1, rows: [], hasMore: false })
    expect(zero.fetch.mock.calls.length).toBeLessThan(17)
  })
  it('returns the first page if eviction races the last-page repair', async () => {
    const { list, fetch } = fixture(61)
    const afterProbe = vi.fn(async (page: number, size: number) => {
      if (page === 4 && size === 20) list.splice(5)
      return fetch(page, size)
    })
    expect(await fetchCacheFilePage(6, afterProbe)).toEqual({ page: 1, rows: [1, 2, 3, 4, 5], hasMore: false })
  })
})
