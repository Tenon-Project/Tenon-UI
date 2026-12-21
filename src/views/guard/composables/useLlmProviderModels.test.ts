import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const api = vi.hoisted(() => ({
  listLlmProviders: vi.fn(),
  listLlmProviderModels: vi.fn(),
}))

vi.mock('@/shared/api/llm_providers', () => api)

import { useLlmProviderModels } from './useLlmProviderModels'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useLlmProviderModels', () => {
  beforeEach(() => {
    api.listLlmProviders.mockReset()
    api.listLlmProviderModels.mockReset()
  })

  it('loads providers and models for the current provider', async () => {
    api.listLlmProviders.mockResolvedValue([
      { value: 'p1', title: 'Provider 1', enabled: true, model_count: 1 },
    ])
    api.listLlmProviderModels.mockResolvedValue([
      { value: 'm1', title: 'Model 1', context_window: 128000 },
    ])
    const state = useLlmProviderModels({ providerKey: () => 'p1' })

    await state.reload()

    expect(api.listLlmProviders).toHaveBeenCalledTimes(1)
    expect(api.listLlmProviderModels).toHaveBeenCalledWith('p1')
    expect(state.providers.value).toEqual([
      { value: 'p1', title: 'Provider 1', enabled: true, model_count: 1 },
    ])
    expect(state.models.value).toEqual([
      { value: 'm1', title: 'Model 1', context_window: 128000 },
    ])
    expect(state.providersLoading.value).toBe(false)
    expect(state.modelsLoading.value).toBe(false)
    expect(state.providersError.value).toBe('')
    expect(state.modelsError.value).toBe('')
  })

  it('clears models and reloads the model catalog when provider changes', async () => {
    const providerKey = ref('p1')
    const onProviderChanged = vi.fn(() => {
      providerKey.value = 'p2'
    })
    api.listLlmProviders.mockResolvedValue([])
    api.listLlmProviderModels.mockImplementation((key: string) =>
      Promise.resolve([
        { value: `${key}-default`, title: `${key} default`, context_window: 0 },
      ]),
    )
    const state = useLlmProviderModels({ providerKey: () => providerKey.value, onProviderChanged })
    state.models.value = [{ value: 'old-model', title: 'Old model', context_window: 0 }]

    await state.handleProviderChange('p2')

    expect(onProviderChanged).toHaveBeenCalledTimes(1)
    expect(api.listLlmProviderModels).toHaveBeenCalledWith('p2')
    expect(state.models.value).toEqual([
      { value: 'p2-default', title: 'p2 default', context_window: 0 },
    ])
  })

  it('ignores stale model responses when providers switch quickly', async () => {
    const first = deferred<Array<{ value: string; title: string; context_window: number }>>()
    const second = deferred<Array<{ value: string; title: string; context_window: number }>>()
    api.listLlmProviderModels
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const state = useLlmProviderModels({ providerKey: () => 'p1' })

    const firstLoad = state.handleProviderChange('p1')
    const secondLoad = state.handleProviderChange('p2')
    second.resolve([{ value: 'p2-model', title: 'P2 model', context_window: 0 }])
    await secondLoad
    first.resolve([{ value: 'p1-model', title: 'P1 model', context_window: 0 }])
    await firstLoad

    expect(state.models.value).toEqual([
      { value: 'p2-model', title: 'P2 model', context_window: 0 },
    ])
    expect(state.modelsLoading.value).toBe(false)
  })

  it('reloads models without invoking the provider-change reset', async () => {
    const onProviderChanged = vi.fn()
    api.listLlmProviderModels.mockResolvedValue([
      { value: 'm2', title: 'Model 2', context_window: 0 },
    ])
    const state = useLlmProviderModels({ providerKey: () => 'p1', onProviderChanged })
    state.models.value = [{ value: 'm1', title: 'Model 1', context_window: 0 }]

    await state.reloadModels('p1')

    expect(onProviderChanged).not.toHaveBeenCalled()
    expect(api.listLlmProviderModels).toHaveBeenCalledWith('p1')
    expect(state.models.value).toEqual([
      { value: 'm2', title: 'Model 2', context_window: 0 },
    ])
  })

  it('records provider and model load failures', async () => {
    api.listLlmProviders.mockRejectedValueOnce(new Error('providers down'))
    api.listLlmProviderModels.mockRejectedValueOnce(new Error('models down'))
    const state = useLlmProviderModels({ providerKey: () => 'p1' })

    await state.reload()

    expect(state.providers.value).toEqual([])
    expect(state.models.value).toEqual([])
    expect(state.providersError.value).toBe('providers down')
    expect(state.modelsError.value).toBe('models down')
    expect(state.providersLoading.value).toBe(false)
    expect(state.modelsLoading.value).toBe(false)
  })

  it('keeps the last successful options when a refresh fails', async () => {
    api.listLlmProviders.mockResolvedValueOnce([
      { value: 'p1', title: 'Provider 1', enabled: true, model_count: 1 },
    ])
    api.listLlmProviderModels.mockResolvedValueOnce([
      { value: 'm1', title: 'Model 1', context_window: 0 },
    ])
    const state = useLlmProviderModels({ providerKey: () => 'p1' })
    await state.reload()

    api.listLlmProviders.mockRejectedValueOnce(new Error('providers down'))
    api.listLlmProviderModels.mockRejectedValueOnce(new Error('models down'))
    await state.reload()

    expect(state.providers.value).toEqual([
      { value: 'p1', title: 'Provider 1', enabled: true, model_count: 1 },
    ])
    expect(state.models.value).toEqual([
      { value: 'm1', title: 'Model 1', context_window: 0 },
    ])
    expect(state.providersError.value).toBe('providers down')
    expect(state.modelsError.value).toBe('models down')
  })

  it('ignores stale provider responses when reloads overlap', async () => {
    const first = deferred<Array<{ value: string; title: string; enabled: boolean; model_count: number }>>()
    const second = deferred<Array<{ value: string; title: string; enabled: boolean; model_count: number }>>()
    api.listLlmProviders
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    api.listLlmProviderModels.mockResolvedValue([
      { value: 'm1', title: 'Model 1', context_window: 0 },
    ])
    const state = useLlmProviderModels({ providerKey: () => 'p1' })

    const firstReload = state.reload()
    const secondReload = state.reload()
    second.resolve([{ value: 'p2', title: 'Provider 2', enabled: true, model_count: 0 }])
    await secondReload
    first.resolve([{ value: 'p1', title: 'Provider 1', enabled: true, model_count: 0 }])
    await firstReload

    expect(state.providers.value).toEqual([
      { value: 'p2', title: 'Provider 2', enabled: true, model_count: 0 },
    ])
    expect(api.listLlmProviderModels).toHaveBeenCalledTimes(1)
    expect(state.providersLoading.value).toBe(false)
  })
})
