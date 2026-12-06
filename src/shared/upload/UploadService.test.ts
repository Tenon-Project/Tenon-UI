import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UploadService } from './UploadService'

// tokenStorage 会拒绝格式非法的 token，上传鉴权测试需使用
// JWT 形式（header.payload.signature）的 access 值。
function makeJwt(subject: string): string {
  const enc = (obj: Record<string, unknown>) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const header = enc({ alg: 'HS256', typ: 'JWT' })
  const payload = enc({ sub: subject })
  return `${header}.${payload}.sig`
}

describe('UploadService', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('uses token storage for upload authorization', async () => {
    const token = makeJwt('session-token')
    sessionStorage.setItem('accessToken', token)
    localStorage.setItem('access_token', makeJwt('legacy-local-token'))
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      json: () => Promise.resolve({ status: 1 }),
    } as Response)

    await new UploadService('/api/files').uploadChunk(new File(['a'], 'a.txt'), 0, 1, 'hash')

    expect(fetchMock).toHaveBeenCalledWith('/api/files/upload/chunk', expect.objectContaining({
      headers: { Authorization: `Bearer ${token}` },
    }))
  })

  it('uses remembered local tokens for upload authorization', async () => {
    const token = makeJwt('local-token')
    localStorage.setItem('authStorageMode', 'persistent')
    localStorage.setItem('accessToken', token)
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      json: () => Promise.resolve({ status: 1 }),
    } as Response)

    await new UploadService('/api/files').uploadChunk(new File(['a'], 'a.txt'), 0, 1, 'hash')

    expect(fetchMock).toHaveBeenCalledWith('/api/files/upload/chunk', expect.objectContaining({
      headers: { Authorization: `Bearer ${token}` },
    }))
  })
})
