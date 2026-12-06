import { defineComponent, h, provide } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import { createPluginSDK, pluginSDKKey, providePluginSDK, usePluginHost, usePluginPersistentState, usePluginSSE } from './index'

describe('plugin sdk', () => {
  it('public facade and dynamic module cache expose the same managed stream client', async () => {
    const runtime = await import('@/shared/plugin-sdk/index')
    const facade = await import('@/shared/plugin-sdk/plugin-sdk')
    expect(runtime.PluginStreamClient).toBe(facade.PluginStreamClient)
  })
  it('prefixes plugin-local api requests and blocks raw host access by default', async () => {
    const hostClient = {
      request: vi.fn().mockResolvedValue({ status: 1, data: { ok: true } }),
      get: vi.fn().mockResolvedValue({ status: 1, data: { list: [1] } }),
      post: vi.fn().mockResolvedValue({ status: 1, data: { saved: true } }),
    }

    const sdk = createPluginSDK({
      pluginId: 'example-agent',
      permissions: ['plugin.example-agent.use'],
      client: hostClient,
    })

    await expect(sdk.api.get('/config')).resolves.toEqual({ list: [1] })
    await expect(sdk.api.post('/config', { enabled: true })).resolves.toEqual({ saved: true })
    await expect(sdk.api.request('/config', { method: 'PUT', data: { enabled: false } })).resolves.toEqual({ ok: true })

    expect(hostClient.get).toHaveBeenCalledWith('/api/plugins/example-agent/config', {})
    expect(hostClient.post).toHaveBeenCalledWith('/api/plugins/example-agent/config', { enabled: true }, {})
    expect(hostClient.request).toHaveBeenCalledWith({
      url: '/api/plugins/example-agent/config',
      method: 'PUT',
      data: { enabled: false },
      headers: undefined,
      params: undefined,
      responseType: undefined,
      withCredentials: undefined,
      timeout: undefined,
      validateStatus: undefined,
    })
    await expect(sdk.api.raw.get?.('/api/users/me')).rejects.toMatchObject({
      code: 'PLUGIN_HTTP_RAW_HOST_ACCESS_DENIED',
    })

    hostClient.request.mockClear()
    await expect(sdk.api.request('/config', { raw: true })).rejects.toMatchObject({
      code: 'PLUGIN_HTTP_RAW_HOST_ACCESS_DENIED',
    })
    expect(hostClient.request).not.toHaveBeenCalled()
  })

  it('creates a managed PluginStreamClient for SSE subscriptions', () => {
    const hostClient = {
      request: vi.fn().mockResolvedValue({ status: 1, data: { ok: true } }),
      get: vi.fn(),
      post: vi.fn(),
    }
    const sdk = createPluginSDK({ pluginId: 'demo', permissions: [], client: hostClient })
    let stream: any = null

    const Child = defineComponent({
      setup() {
        stream = usePluginSSE({
          streamId: 'plugin/demo/logs',
          fetchTicket: async () => ({
            url: '/api/plugins/demo/streams/logs/sse?ws_ticket=t',
            expires_at: 1,
          }),
        })
        return () => h('div', stream?.status.value)
      },
    })
    const Parent = defineComponent({
      setup() {
        provide(pluginSDKKey, sdk)
        return () => h(Child)
      },
    })

    mount(Parent)

    expect(stream?.status.value).toBe('idle')
    expect(stream?.client.currentStatus).toBe('idle')
  })

  it('provides the stable plugin SDK keys and blocks sensitive local state', async () => {
    const hostClient = {
      request: vi.fn().mockResolvedValue({ status: 1, data: { ok: true } }),
      get: vi.fn(),
      post: vi.fn(),
    }
    const sdk = createPluginSDK({ pluginId: 'demo', permissions: ['plugin.demo.read'], client: hostClient })
    let host: any = null
    let state: any = null

    const Child = defineComponent({
      setup() {
        host = usePluginHost()
        state = usePluginPersistentState('view.mode', 'table')
        return () => h('button', { onClick: () => { state.value = 'card' } }, host.pluginId)
      },
    })
    const Parent = defineComponent({
      setup() {
        providePluginSDK(sdk)
        return () => h(Child)
      },
    })

    const wrapper = mount(Parent)
    await wrapper.get('button').trigger('click')

    expect(host.pluginId).toBe('demo')
    expect(state.value).toBe('card')
    expect(() => sdk.storage.set('access_token', 'secret')).toThrow(/不能保存/)
  })
})
