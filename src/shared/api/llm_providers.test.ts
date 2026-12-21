import { beforeEach, describe, expect, it, vi } from 'vitest'

const get = vi.fn()

vi.mock('@/shared/api/http', () => ({
  default: { get: (...args: unknown[]) => get(...args) },
}))

import { listLlmProviderModels, listLlmProviders } from './llm_providers'

describe('llm providers API client', () => {
  beforeEach(() => {
    get.mockReset()
  })

  it('lists providers from the interceptor-unwrapped envelope', async () => {
    get.mockResolvedValueOnce({
      ok: true,
      options: [
        { value: 'llama-swap', title: 'llama-swap', enabled: true, model_count: 2 },
        { value: 'disabled-provider', title: '已停用（已停用）', enabled: false, model_count: 0 },
      ],
    })

    await expect(listLlmProviders()).resolves.toEqual([
      { value: 'llama-swap', title: 'llama-swap', enabled: true, model_count: 2 },
      { value: 'disabled-provider', title: '已停用（已停用）', enabled: false, model_count: 0 },
    ])
    expect(get).toHaveBeenCalledWith('/api/llm/providers')
  })

  it('normalizes raw axios envelopes and rejects malformed entries', async () => {
    get.mockResolvedValueOnce({
      data: {
        status: 1,
        data: {
          options: [
            { id: 'p1', name: 'Provider 1', model_count: '3' },
            { title: 'missing value' },
            null,
            'not-an-object',
          ],
        },
      },
    })

    await expect(listLlmProviders()).resolves.toEqual([
      { value: 'p1', title: 'Provider 1', enabled: true, model_count: 3 },
    ])
  })

  it('returns an empty list when the payload has no options', async () => {
    get.mockResolvedValueOnce({})

    await expect(listLlmProviders()).resolves.toEqual([])
  })

  it('requests provider models only when provider key is present', async () => {
    get.mockResolvedValueOnce({
      ok: true,
      options: [
        { value: 'deepseek-flash', title: 'DeepSeek Flash · 上下文 128000', context_window: 128000 },
        { name: 'model-b', context_window: '0' },
      ],
    })

    await expect(listLlmProviderModels('llama-swap')).resolves.toEqual([
      { value: 'deepseek-flash', title: 'DeepSeek Flash · 上下文 128000', context_window: 128000 },
      { value: 'model-b', title: 'model-b', context_window: 0 },
    ])
    expect(get).toHaveBeenCalledWith('/api/llm/providers/models', {
      params: { provider_key: 'llama-swap' },
    })

    await expect(listLlmProviderModels('   ')).resolves.toEqual([])
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('propagates request failures to callers', async () => {
    get.mockRejectedValueOnce(new Error('permission denied'))

    await expect(listLlmProviders()).rejects.toThrow('permission denied')
  })
})
