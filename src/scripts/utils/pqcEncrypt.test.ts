import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ml_kem1024 } from '@noble/post-quantum/ml-kem.js'
import { gcm } from '@noble/ciphers/aes.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { sha384 } from '@noble/hashes/sha2.js'

const { mockGetPublicKeyApi } = vi.hoisted(() => ({
  mockGetPublicKeyApi: vi.fn(),
}))

vi.mock('@/shared/api/auth', () => ({
  getPublicKeyApi: mockGetPublicKeyApi,
}))

vi.stubGlobal('TextEncoder', TextEncoder)
vi.stubGlobal('btoa', (str: string) => Buffer.from(str, 'binary').toString('base64'))
vi.stubGlobal('atob', (str: string) => Buffer.from(str, 'base64').toString('binary'))

import pqcEncrypt, { canUseLoopbackPlaintextLogin } from './pqcEncrypt'

describe('pqcEncrypt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getPublicKey fetches and validates ML-KEM-1024 bundle from API', async () => {
    const kp = ml_kem1024.keygen()
    const pubB64 = Buffer.from(kp.publicKey).toString('base64')
    mockGetPublicKeyApi.mockResolvedValue({
      data: {
        algorithm: 'ML-KEM-1024+HKDF-SHA384+AES-256-GCM',
        envelope_version: 'pqc1',
        key_id: 'kem_1700000000_abcdef012345',
        public_key: pubB64,
        expires_at: 1700000300,
      },
    })

    const bundle = await pqcEncrypt.getPublicKey()
    expect(mockGetPublicKeyApi).toHaveBeenCalled()
    expect(bundle.envelope_version).toBe('pqc1')
    expect(bundle.key_id).toBe('kem_1700000000_abcdef012345')
    expect(bundle.public_key).toBe(pubB64)
  })

  it('encryptPassword produces a valid pqc1 ML-KEM-1024 + AES-256-GCM envelope without subtle', async () => {
    const kp = ml_kem1024.keygen()
    const bundle = {
      algorithm: 'ML-KEM-1024+HKDF-SHA384+AES-256-GCM',
      envelope_version: 'pqc1',
      key_id: 'kem_1700000000_abcdef012345',
      public_key: Buffer.from(kp.publicKey).toString('base64'),
    }

    const envelope = await pqcEncrypt.encryptPassword(
      'QuantumSafePassword!2026',
      bundle,
      (length) => Uint8Array.from({ length }, (_v, idx) => (idx + 11) & 0xff),
    )
    const parts = envelope.split('.')
    expect(parts).toHaveLength(5)
    expect(parts[0]).toBe('pqc1')
    expect(parts[1]).toBe(bundle.key_id)

    const kemCt = new Uint8Array(Buffer.from(parts[2], 'base64url'))
    const nonce = new Uint8Array(Buffer.from(parts[3], 'base64url'))
    const aeadCt = new Uint8Array(Buffer.from(parts[4], 'base64url'))

    expect(kemCt.length).toBe(1568)
    expect(nonce.length).toBe(12)

    const ss = ml_kem1024.decapsulate(kemCt, kp.secretKey)
    const aesKey = hkdf(
      sha384,
      ss,
      Buffer.from(bundle.key_id, 'ascii'),
      Buffer.from('tenon.pwd.transport.pqc1', 'ascii'),
      32,
    )
    const plaintext = gcm(aesKey, nonce, Buffer.from(`pqc1.${bundle.key_id}`, 'ascii')).decrypt(aeadCt)
    expect(new TextDecoder().decode(plaintext)).toBe('QuantumSafePassword!2026')
  })

  it('only permits plaintext fallback on localhost HTTP with no getRandomValues', () => {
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
      { getRandomValues: vi.fn() } as unknown as Crypto,
    )).toBe(false)
  })
})
