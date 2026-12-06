import { describe, it, expect, vi, beforeEach } from 'vitest'
import { constants, generateKeyPairSync, privateDecrypt } from 'node:crypto'

const { mockGetPublicKeyApi } = vi.hoisted(() => ({
  mockGetPublicKeyApi: vi.fn(),
}))

vi.mock('@/shared/api/auth', () => ({
  getPublicKeyApi: mockGetPublicKeyApi,
}))

vi.stubGlobal('crypto', {
  subtle: {
    importKey: vi.fn().mockResolvedValue('mock-key'),
    encrypt: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3, 4]).buffer),
  },
})

vi.stubGlobal('TextEncoder', TextEncoder)
vi.stubGlobal('btoa', (str: string) => Buffer.from(str, 'binary').toString('base64'))

import rsaEncrypt, { canUseLoopbackPlaintextLogin, encryptPasswordWithOaepFallback } from './rsaEncrypt'

describe('rsaEncrypt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getPublicKey fetches from API', async () => {
    mockGetPublicKeyApi.mockResolvedValue({ data: { public_key: 'test-key' } })
    const key = await rsaEncrypt.getPublicKey()
    expect(mockGetPublicKeyApi).toHaveBeenCalled()
    expect(key).toBe('test-key')
  })

  it('encryptPassword returns base64 string', async () => {
    const result = await rsaEncrypt.encryptPassword('password123', '-----BEGIN PUBLIC KEY-----\ntest\n-----END PUBLIC KEY-----')
    expect(result).toBeTypeOf('string')
    expect(result.length).toBeGreaterThan(0)
  })

  it('fallback keeps the RSA-OAEP-SHA256 contract without WebCrypto.subtle', () => {
    const pair = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    })
    const ciphertext = encryptPasswordWithOaepFallback(
      'WorkspacePanelE2E@local-http',
      pair.publicKey,
      length => Uint8Array.from({ length }, (_value, index) => (index + 17) & 0xff),
    )
    const plaintext = privateDecrypt(
      {
        key: pair.privateKey,
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      Buffer.from(ciphertext, 'base64'),
    ).toString('utf8')
    expect(plaintext).toBe('WorkspacePanelE2E@local-http')
  })

  it('only permits plaintext compatibility for localhost HTTP with no crypto primitives', () => {
    expect(canUseLoopbackPlaintextLogin(
      { protocol: 'http:', hostname: 'localhost' } as Location,
      {} as Crypto,
    )).toBe(true)
    expect(canUseLoopbackPlaintextLogin(
      { protocol: 'https:', hostname: 'localhost' } as Location,
      {} as Crypto,
    )).toBe(false)
    expect(canUseLoopbackPlaintextLogin(
      { protocol: 'http:', hostname: 'panel.example.test' } as Location,
      {} as Crypto,
    )).toBe(false)
    expect(canUseLoopbackPlaintextLogin(
      { protocol: 'http:', hostname: 'localhost' } as Location,
      { getRandomValues: vi.fn(), subtle: undefined } as unknown as Crypto,
    )).toBe(false)
  })
})
