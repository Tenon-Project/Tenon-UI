import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpMock = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/shared/api/http', () => ({ default: httpMock }))

import {
  loadInlineCompletionOptions,
  resetInlineCompletionOptionsCache,
} from '@/shared/editor/inlineCompletionConfig'

describe('loadInlineCompletionOptions', () => {
  beforeEach(() => {
    httpMock.get.mockReset()
    resetInlineCompletionOptionsCache()
  })

  it('服务端未启用时返回 enabled=false', async () => {
    httpMock.get.mockResolvedValue({ data: { enabled: false } })
    const options = await loadInlineCompletionOptions()
    expect(options.enabled).toBe(false)
  })

  it('服务端启用时按秒透传并换算毫秒预算', async () => {
    httpMock.get.mockResolvedValue({
      data: { enabled: true, timeout_s: 2, max_prefix_lines: 40, debounce_s: 0.5 },
    })
    const options = await loadInlineCompletionOptions()
    expect(options).toMatchObject({
      enabled: true,
      timeoutMs: 2000,
      maxPrefixLines: 40,
      debounceMs: 500,
    })
  })

  it('越界数值被收敛到安全区间', async () => {
    httpMock.get.mockResolvedValue({
      data: { enabled: true, timeout_s: 999999, max_prefix_lines: 1, debounce_s: 0 },
    })
    const options = await loadInlineCompletionOptions()
    expect(options.timeoutMs).toBeLessThanOrEqual(10000)
    expect(options.maxPrefixLines).toBeGreaterThanOrEqual(10)
    expect(options.debounceMs).toBeGreaterThanOrEqual(100)
  })

  it('非数值回退默认值', async () => {
    httpMock.get.mockResolvedValue({
      data: { enabled: true, timeout_s: 'abc', max_prefix_lines: null },
    })
    const options = await loadInlineCompletionOptions()
    expect(options.timeoutMs).toBe(3000)
    expect(options.maxPrefixLines).toBe(60)
  })

  it('请求失败按未启用处理', async () => {
    httpMock.get.mockRejectedValue(new Error('401'))
    const options = await loadInlineCompletionOptions()
    expect(options.enabled).toBe(false)
  })

  it('缺字段的响应按未启用处理', async () => {
    httpMock.get.mockResolvedValue({ data: {} })
    const options = await loadInlineCompletionOptions()
    expect(options.enabled).toBe(false)
  })

  it('同一页面生命周期只请求一次', async () => {
    httpMock.get.mockResolvedValue({ data: { enabled: true } })
    await loadInlineCompletionOptions()
    await loadInlineCompletionOptions()
    expect(httpMock.get).toHaveBeenCalledTimes(1)
  })

  it('force 可绕过缓存重新读取', async () => {
    httpMock.get.mockResolvedValue({ data: { enabled: true } })
    await loadInlineCompletionOptions()
    await loadInlineCompletionOptions(true)
    expect(httpMock.get).toHaveBeenCalledTimes(2)
  })
})
