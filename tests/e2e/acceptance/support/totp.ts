// RFC 6238 TOTP 计算（base32 种子 + SHA-1 HMAC，30s 周期，6 位）。
// 与面板 2FA 绑定种子口径一致；取码在填写时刻进行，规避 30s 窗口竞态。
import crypto from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32Decode(input: string): Buffer {
  const clean = String(input).toUpperCase().replace(/[\s-]/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch)
    if (idx < 0) throw new Error('非法 base32 种子')
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  if (bits > 0) bytes.push((value << (8 - bits)) & 0xff)
  return Buffer.from(bytes)
}

/** 按 RFC 6238 计算当前 6 位 TOTP 码。 */
export function totp(secretBase32: string, nowMs: number = Date.now()): string {
  const counter = Math.floor(nowMs / 1000 / 30)
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(counter))
  const hmac = crypto.createHmac('sha1', base32Decode(secretBase32)).update(buf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const code = (((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) | hmac[offset + 3]) % 1_000_000
  return String(code).padStart(6, '0')
}
