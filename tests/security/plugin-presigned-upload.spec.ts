import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPluginHttpClient } from '@/shared/plugin-sdk/pluginHttpClient'

function signedUrl(path = '/objects/plugin/example-plugin/source.zip', host = 'storage.internal:9000') {
  const query = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': 'ACCESSKEY/20261023/us-east-1/s3/aws4_request',
    'X-Amz-Date': '20261023T000000Z',
    'X-Amz-Expires': '3600',
    'X-Amz-SignedHeaders': 'host',
    'X-Amz-Signature': 'a'.repeat(64),
  })
  return `http://${host}${path}?${query}`
}

afterEach(() => { vi.unstubAllGlobals() })

describe('plugin presigned object upload', () => {
  it.each(['/objects/plugin/example-plugin/source.zip', '/minio/objects/plugin/example-plugin/source.zip'])(
    'uploads %s through the credential-free fixed proxy, not the authenticated client', async path => {
      const fetch = vi.fn().mockResolvedValue({ ok: true, redirected: false, status: 200 })
      vi.stubGlobal('fetch', fetch)
      const authenticated = { put: vi.fn(), request: vi.fn() }
      const client = createPluginHttpClient({ pluginId: 'example-plugin', client: authenticated })
      const body = new File(['zip'], 'source.zip')
      const controller = new AbortController()
      await expect(client.putPresigned(signedUrl(path), body, { objectKey: 'source.zip', signal: controller.signal })).resolves.toBeUndefined()
      expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/^\/minio\/objects\/plugin\/example-plugin\/source.zip\?/), {
        method: 'PUT', body, signal: controller.signal,
        credentials: 'omit', mode: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Minio-Presigned-Host': 'storage.internal:9000' },
      })
      expect(authenticated.put).not.toHaveBeenCalled()
      expect(authenticated.request).not.toHaveBeenCalled()
    },
  )

  it('uploads a Panel capability ticket whose base64 payload and signature contain dots', async () => {
    // 真实票据形态：/api/s3/storage/object/<base64url>.<hmac>（S3 降级本地模式）。
    const fetch = vi.fn().mockResolvedValue({ ok: true, redirected: false, status: 200 })
    vi.stubGlobal('fetch', fetch)
    const client = createPluginHttpClient({ pluginId: 'example-plugin' })
    const ticket = '/api/s3/storage/object/eyJidWNrZXQiOiJidWNrZXQifQ.c2lnbmF0dXJlLWJhc2U2NA'
    const body = new Blob(['zip'])
    await expect(client.putPresigned(ticket, body, { objectKey: 'source.zip' })).resolves.toBeUndefined()
    expect(fetch).toHaveBeenCalledWith(ticket, expect.objectContaining({
      method: 'PUT', credentials: 'omit', mode: 'same-origin',
      headers: { 'Content-Type': 'application/octet-stream' },
    }))
  })

  it.each([
    '/api/s3/storage/object/',
    '/api/s3/storage/object/..%2f..%2fetc',
    '/api/s3/storage/object/../../etc/passwd',
    '/api/s3/storage/object/short',
    '/api/s3/storage/object/abc def',
    '/minio/api/s3/storage/object/eyJidWNrZXQifQ.c2ln',
  ])('rejects a malformed Panel ticket target (%#)', async url => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const client = createPluginHttpClient({ pluginId: 'example-plugin' })
    await expect(client.putPresigned(url, new Blob(['zip']), { objectKey: 'source.zip' }))
      .rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_TARGET_DENIED' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([
    signedUrl('/objects/plugin/other-plugin/file'),
    signedUrl('/objects/plugin/example-plugin-extra/file'),
    signedUrl('/objects/plugin/example-plugin/../other-plugin/file'),
    signedUrl('/objects/plugin/example-plugin/%2e%2e/other-plugin/file'),
    signedUrl('/objects/plugin/example-plugin/%2fother/file'),
    signedUrl('/objects/plugin/example-plugin/%252fother/file'),
    signedUrl('/objects/plugin/example-plugin/%5cother/file'),
    signedUrl('/objects/plugin/example-plugin/%00file'),
    signedUrl('/objects/plugin/example-plugin//file'),
    signedUrl('/%6dinio/objects/plugin/example-plugin/source.zip'),
    signedUrl('/m%69nio/objects/plugin/example-plugin/source.zip'),
    signedUrl('/api/users/me'),
    signedUrl('/objects/plugin/example-plugin/file', 'user:pass@storage.internal'),
    signedUrl() + '#fragment',
    signedUrl() + '&X-Amz-Signature=' + 'b'.repeat(64),
    signedUrl().replace('AWS4-HMAC-SHA256', 'invalid'),
    signedUrl().replace('X-Amz-Expires=3600', 'X-Amz-Expires=604801'),
    signedUrl().replace('X-Amz-SignedHeaders=host', 'X-Amz-SignedHeaders=authorization%3Bhost'),
    signedUrl().replace('X-Amz-Signature=' + 'a'.repeat(64), 'X-Amz-Signature=no'),
    signedUrl().replace('http:', 'file:'),
    signedUrl().replace('http:', 'javascript:'),
    signedUrl() + '&unknown=1',
    '/minio/objects/plugin/example-plugin/file?X-Amz-Signature=' + 'a'.repeat(64),
    '//storage.internal/objects/plugin/example-plugin/file',
  ])('rejects an invalid or out-of-scope target before transport (%#)', async url => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const client = createPluginHttpClient({ pluginId: 'example-plugin' })
    await expect(client.putPresigned(url, new Blob(['zip']), { objectKey: 'source.zip' })).rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_TARGET_DENIED' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('rejects an anonymous scope, empty data, and arbitrary transport options', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await expect(createPluginHttpClient().putPresigned(signedUrl(), new Blob(['zip']), { objectKey: 'source.zip' })).rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_TARGET_DENIED' })
    const client = createPluginHttpClient({ pluginId: 'example-plugin' })
    await expect(client.putPresigned(signedUrl(), new Blob([]), { objectKey: 'source.zip' })).rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_INVALID_BODY' })
    await expect(client.putPresigned(signedUrl(), new Blob(['zip']), { headers: { Authorization: 'secret' } } as never)).rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_TARGET_DENIED' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('binds the expected object and ignores a mutated public plugin id', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const client = createPluginHttpClient({ pluginId: 'example-plugin' })
    await expect(client.putPresigned(signedUrl(), new Blob(['zip']), { objectKey: 'different.zip' })).rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_TARGET_DENIED' })
    client.pluginId = 'other-plugin'
    await expect(client.putPresigned(signedUrl('/objects/plugin/other-plugin/source.zip'), new Blob(['zip']), { objectKey: 'source.zip' })).rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_TARGET_DENIED' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('fails closed for an aborted signal before or during transfer', async () => {
    const controller = new AbortController()
    const fetch = vi.fn().mockImplementation((_url, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(new Error('transport aborted')), { once: true })
    }))
    vi.stubGlobal('fetch', fetch)
    const client = createPluginHttpClient({ pluginId: 'example-plugin' })
    const pending = client.putPresigned(signedUrl(), new Blob(['zip']), { objectKey: 'source.zip', signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_ABORTED' })
    await expect(client.putPresigned(signedUrl(), new Blob(['zip']), { objectKey: 'source.zip', signal: controller.signal })).rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_ABORTED' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    { ok: false, redirected: false, status: 403 },
    { ok: true, redirected: true, status: 200 },
  ])('does not expose upstream response bodies or accept redirects', async response => {
    const text = vi.fn().mockResolvedValue('signed URL or token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ...response, text }))
    await expect(createPluginHttpClient({ pluginId: 'example-plugin' }).putPresigned(signedUrl(), new Blob(['zip']), { objectKey: 'source.zip' })).rejects.toMatchObject({ code: 'PLUGIN_UPLOAD_FAILED', status: response.status })
    expect(text).not.toHaveBeenCalled()
  })

  it('redacts transport exceptions and leaves ordinary HTTP restrictions intact', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(signedUrl())))
    const client = createPluginHttpClient({ pluginId: 'example-plugin' })
    const error = await client.putPresigned(signedUrl(), new Blob(['zip']), { objectKey: 'source.zip' }).catch((value: unknown) => value)
    expect(error).toMatchObject({ message: 'PLUGIN_UPLOAD_FAILED' })
    expect(() => client.put(signedUrl(), new Blob(['zip']))).toThrow('PLUGIN_HTTP_ABSOLUTE_URL_DENIED')
    expect(() => client.put('/api/users/me', {})).toThrow('PLUGIN_HTTP_HOST_API_DENIED')
  })
})
