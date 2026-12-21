import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  createAgentModelGrant: vi.fn(),
  deleteAgentModelGrant: vi.fn(),
  listAgentModelGrants: vi.fn(),
  listModels: vi.fn(),
}))

vi.mock('@/views/agent/services/agentConfigApi.ts', () => ({
  createAgentModelGrant: api.createAgentModelGrant,
  deleteAgentModelGrant: api.deleteAgentModelGrant,
  listAgentModelGrants: api.listAgentModelGrants,
}))

vi.mock('@/views/agent/services/apiClient', () => ({
  createAgentApiClient: () => ({ listModels: api.listModels }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: vi.fn(), showError: vi.fn(), showInfo: vi.fn() },
}))

import i18n from '@/i18n'
import ModelGrantManager from './ModelGrantManager.vue'

function grantsResponse(providers: Array<{ provider_key: string; display_name: string }>) {
  return {
    list: [],
    roles: [{ id: 'r1', key: 'admin', name: '管理员' }],
    providers,
  }
}

function mountManager() {
  i18n.global.locale.value = 'zh-CN'
  return mount(ModelGrantManager, {
    props: { apiBase: '/api/agent', canManage: true },
    global: {
      plugins: [createVuetify(), i18n],
      stubs: { AgentDangerConfirmDialog: true },
    },
  })
}

describe('ModelGrantManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.listAgentModelGrants.mockResolvedValue(grantsResponse([
      { provider_key: 'llama-swap', display_name: 'llama-swap' },
    ]))
    api.listModels.mockResolvedValue({
      models: [
        { provider_key: 'llama-swap', model_name: 'deepseek-flash' },
      ],
    })
  })

  it('loads provider options and model catalog on mount', async () => {
    const wrapper = mountManager()
    await flushPromises()

    const providerOptions = wrapper.find('[data-test="model-grant-provider"]').findAll('option')
    expect(providerOptions.map((option) => option.text())).toEqual(['选择供应商', 'llama-swap'])
    expect(wrapper.html()).toContain('llama-swap')
    wrapper.unmount()
  })

  it('reloads providers and models after an external provider change', async () => {
    const wrapper = mountManager()
    await flushPromises()

    api.listAgentModelGrants.mockResolvedValueOnce(grantsResponse([
      { provider_key: 'llama-swap', display_name: 'llama-swap' },
      { provider_key: 'deepseek', display_name: 'DeepSeek' },
    ]))
    api.listModels.mockResolvedValueOnce({
      models: [
        { provider_key: 'llama-swap', model_name: 'deepseek-flash' },
        { provider_key: 'deepseek', model_name: 'deepseek-chat' },
      ],
    })

    await (wrapper.vm as unknown as { reload: () => Promise<void> }).reload()
    await flushPromises()

    const options = wrapper.find('[data-test="model-grant-provider"]').findAll('option')
    expect(options.map((option) => option.text())).toEqual(['选择供应商', 'llama-swap', 'DeepSeek'])

    await wrapper.find('[data-test="model-grant-provider"]').setValue('deepseek')
    await flushPromises()
    const modelOptions = wrapper.find('[data-test="model-grant-model"]').findAll('option')
    expect(modelOptions.map((option) => option.text())).toEqual(['整个供应商', 'deepseek-chat'])
    wrapper.unmount()
  })

  it('clears a selected model when switching providers and clears stale provider selection', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await wrapper.find('[data-test="model-grant-provider"]').setValue('llama-swap')
    await flushPromises()
    await wrapper.find('[data-test="model-grant-model"]').setValue('deepseek-flash')
    expect((wrapper.find('[data-test="model-grant-model"]').element as HTMLSelectElement).value)
      .toBe('deepseek-flash')

    await wrapper.find('[data-test="model-grant-provider"]').setValue('')
    expect((wrapper.find('[data-test="model-grant-model"]').element as HTMLSelectElement).value).toBe('')

    api.listAgentModelGrants.mockResolvedValueOnce(grantsResponse([
      { provider_key: 'other', display_name: 'Other' },
    ]))
    await (wrapper.vm as unknown as { reload: () => Promise<void> }).reload()
    await flushPromises()
    expect((wrapper.find('[data-test="model-grant-provider"]').element as HTMLSelectElement).value).toBe('')
    wrapper.unmount()
  })
})
