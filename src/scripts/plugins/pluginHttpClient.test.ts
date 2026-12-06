import { describe, expect, it, vi } from 'vitest'

import { createPluginHttpClient, PluginHttpError, resolvePluginApiUrl } from '@/shared/plugin-sdk/pluginHttpClient'

describe('plugin HTTP client adapter', () => {
  it('prefixes relative plugin requests while preserving query and hash suffixes', async () => {
    const hostClient = {
      get: vi.fn().mockResolvedValue({ status: 1, data: { items: [{ id: 1 }] } }),
    }

    const client = createPluginHttpClient({ pluginId: 'example-agent', client: hostClient })
    const response = await client.get('./sessions?status=open#top')

    expect(hostClient.get).toHaveBeenCalledWith('/api/plugins/example-agent/sessions?status=open#top', {})
    expect((response as { data: unknown }).data).toEqual({ items: [{ id: 1 }] })
  })

  it('blocks absolute urls and host api urls by default', async () => {
    expect(() => resolvePluginApiUrl('example-agent', 'https://example.com/api')).toThrow(PluginHttpError)
    expect(() => resolvePluginApiUrl('example-agent', '//example.com/api')).toThrow(PluginHttpError)
    expect(() => resolvePluginApiUrl('example-agent', '/api/users/me')).toThrow(PluginHttpError)
    expect(() => resolvePluginApiUrl('example-agent', '/api/plugins/other/config')).toThrow(PluginHttpError)
    expect(resolvePluginApiUrl('example-agent', '/api/plugins/example-agent/config')).toBe('/api/plugins/example-agent/config')
  })

  it('supports request config objects and rejects raw opt-out by default', async () => {
    const hostClient = {
      request: vi.fn().mockResolvedValue({ status: 1, data: { ok: true } }),
    }

    const client = createPluginHttpClient({ pluginId: 'example-agent', client: hostClient })
    const response = await client.request({
      url: '/config',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'new' }),
    })

    expect(hostClient.request).toHaveBeenCalledWith({
      url: '/api/plugins/example-agent/config',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({ title: 'new' }),
      params: undefined,
      responseType: undefined,
      withCredentials: undefined,
      timeout: undefined,
      validateStatus: undefined,
    })
    await expect(response.json()).resolves.toEqual({ ok: true })

    hostClient.request.mockClear()
    await expect(client.request('/config', { raw: true })).rejects.toMatchObject({
      code: 'PLUGIN_HTTP_RAW_HOST_ACCESS_DENIED',
    })
    await expect(client.raw.get?.('/api/users/me')).rejects.toMatchObject({
      code: 'PLUGIN_HTTP_RAW_HOST_ACCESS_DENIED',
    })
    expect(hostClient.request).not.toHaveBeenCalled()
  })

  it('preserves raw HTTP status for request-style responses', async () => {
    const hostClient = {
      request: vi.fn().mockResolvedValue({
        status: 404,
        statusText: 'Not Found',
        data: { status: 0, message: 'missing' },
      }),
    }

    const client = createPluginHttpClient({ pluginId: 'example-agent', client: hostClient })
    const response = await client.request('/missing')

    expect(response.ok).toBe(false)
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({ status: 0, message: 'missing' })
  })

  it('rejects path traversal in relative requests', () => {
    const client = createPluginHttpClient({ pluginId: 'example-agent', client: { get: vi.fn() } })

    expect(() => client.get('../secret')).toThrow(PluginHttpError)
    expect(() => client.get('../secret')).toThrow('PLUGIN_HTTP_PATH_TRAVERSAL')
  })
})
