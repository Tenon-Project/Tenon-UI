import { getPublicKeyApi } from "@/shared/api/auth";
import CryptoJS from 'crypto-js'

type RandomBytes = (length: number) => Uint8Array

interface RsaPublicKey {
  modulus: bigint
  exponent: bigint
  modulusLength: number
}

type LocationLike = Pick<Location, 'protocol' | 'hostname'>
type CryptoLike = Pick<Crypto, 'subtle' | 'getRandomValues'> | undefined

/**
 * 内置 WebView 的 localhost HTTP 开发入口可能没有任何 WebCrypto 能力。
 * 仅该精确本地来源可使用服务端既有的 password 字段；其他来源必须保持 OAEP。
 */
export function canUseLoopbackPlaintextLogin(
  locationLike: LocationLike = window.location,
  cryptoApi: CryptoLike = window.crypto,
): boolean {
  return locationLike.protocol === 'http:'
    && locationLike.hostname === 'localhost'
    && !cryptoApi?.subtle
    && !cryptoApi?.getRandomValues
}

async function getPublicKey(): Promise<string> {
  const res = await getPublicKeyApi()
  return res.data.public_key
}

async function encryptPassword(password: string, publicKeyPem: string): Promise<string> {
  const cryptoApi = window.crypto
  if (cryptoApi?.subtle) {
    const publicKey = await cryptoApi.subtle.importKey(
      "spki",
      pemToArrayBuffer(publicKeyPem),
      { name: "RSA-OAEP", hash: "SHA-256" },
      true,
      ["encrypt"]
    )
    const encoded = new TextEncoder().encode(password)
    const encrypted = await cryptoApi.subtle.encrypt(
      { name: "RSA-OAEP" },
      publicKey,
      encoded
    )
    return bytesToBase64(new Uint8Array(encrypted))
  }

  // 一些嵌入式 WebView 会允许 localhost HTTP，但不暴露 WebCrypto.subtle。
  // 不能因此退回明文口令：保持与服务端完全相同的 RSA-OAEP-SHA256 契约，
  // 并且只接受浏览器提供的系统级安全随机数。
  return encryptPasswordWithOaepFallback(password, publicKeyPem)
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace("-----BEGIN PUBLIC KEY-----", "")
    .replace("-----END PUBLIC KEY-----", "")
    .replace(/\s/g, "")
  const byteString = atob(b64)
  const byteArray = new Uint8Array(byteString.length)
  for (let i = 0; i < byteString.length; i++) {
    byteArray[i] = byteString.charCodeAt(i)
  }
  return byteArray.buffer
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  return Uint8Array.from(binary, character => character.charCodeAt(0))
}

function concatenate(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0)
  const output = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

function xor(left: Uint8Array, right: Uint8Array): Uint8Array {
  if (left.length !== right.length) throw new Error('RSA 掩码长度无效')
  const output = new Uint8Array(left.length)
  for (let index = 0; index < left.length; index += 1) output[index] = left[index] ^ right[index]
  return output
}

function sha256(value: Uint8Array): Uint8Array {
  const digest = String(
    CryptoJS.SHA256(CryptoJS.lib.WordArray.create(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)))
      .toString(CryptoJS.enc.Hex),
  )
  if (!/^[0-9a-f]{64}$/i.test(digest)) throw new Error('SHA-256 计算失败')
  return Uint8Array.from(digest.match(/.{2}/g) || [], item => Number.parseInt(item, 16))
}

function mgf1(seed: Uint8Array, length: number): Uint8Array {
  const chunks: Uint8Array[] = []
  let produced = 0
  for (let counter = 0; produced < length; counter += 1) {
    if (counter > 0xffff_ffff) throw new Error('RSA 掩码长度无效')
    const counterBytes = new Uint8Array([
      (counter >>> 24) & 0xff,
      (counter >>> 16) & 0xff,
      (counter >>> 8) & 0xff,
      counter & 0xff,
    ])
    chunks.push(sha256(concatenate(seed, counterBytes)))
    produced += 32
  }
  return concatenate(...chunks).slice(0, length)
}

function secureRandomBytes(length: number): Uint8Array {
  const cryptoApi = window.crypto
  if (!cryptoApi?.getRandomValues) {
    throw new Error('当前浏览器不支持安全随机数，无法安全登录')
  }
  return cryptoApi.getRandomValues(new Uint8Array(length))
}

function readDerNode(input: Uint8Array, offset: number): { tag: number, value: Uint8Array, end: number } {
  if (offset + 2 > input.length) throw new Error('RSA 公钥 DER 格式无效')
  const tag = input[offset]
  let cursor = offset + 1
  let length = input[cursor]
  cursor += 1
  if (length & 0x80) {
    const byteCount = length & 0x7f
    if (byteCount === 0 || byteCount > 4 || cursor + byteCount > input.length) {
      throw new Error('RSA 公钥 DER 长度无效')
    }
    length = 0
    for (let index = 0; index < byteCount; index += 1) length = (length * 256) + input[cursor + index]
    cursor += byteCount
  }
  const end = cursor + length
  if (end > input.length) throw new Error('RSA 公钥 DER 长度越界')
  return { tag, value: input.slice(cursor, end), end }
}

function readSingleDerNode(input: Uint8Array, expectedTag: number): Uint8Array {
  const node = readDerNode(input, 0)
  if (node.tag !== expectedTag || node.end !== input.length) throw new Error('RSA 公钥结构无效')
  return node.value
}

function bytesToBigInt(bytes: Uint8Array): bigint {
  let value = 0n
  for (const byte of bytes) value = (value << 8n) | BigInt(byte)
  return value
}

function bigIntToFixedBytes(value: bigint, length: number): Uint8Array {
  if (value < 0n) throw new Error('RSA 密文无效')
  const output = new Uint8Array(length)
  let remaining = value
  for (let index = length - 1; index >= 0; index -= 1) {
    output[index] = Number(remaining & 0xffn)
    remaining >>= 8n
  }
  if (remaining !== 0n) throw new Error('RSA 密文长度无效')
  return output
}

function modularExponent(base: bigint, exponent: bigint, modulus: bigint): bigint {
  if (modulus <= 1n || exponent < 0n) throw new Error('RSA 公钥参数无效')
  let result = 1n
  let factor = base % modulus
  let power = exponent
  while (power > 0n) {
    if (power & 1n) result = (result * factor) % modulus
    factor = (factor * factor) % modulus
    power >>= 1n
  }
  return result
}

function parseRsaPublicKey(publicKeyPem: string): RsaPublicKey {
  const encoded = publicKeyPem
    .replace('-----BEGIN PUBLIC KEY-----', '')
    .replace('-----END PUBLIC KEY-----', '')
    .replace(/\s/g, '')
  if (!encoded) throw new Error('RSA 公钥为空')
  const subjectPublicKeyInfo = readSingleDerNode(base64ToBytes(encoded), 0x30)
  const algorithm = readDerNode(subjectPublicKeyInfo, 0)
  const bitString = readDerNode(subjectPublicKeyInfo, algorithm.end)
  if (algorithm.tag !== 0x30 || bitString.tag !== 0x03 || bitString.end !== subjectPublicKeyInfo.length || bitString.value[0] !== 0) {
    throw new Error('RSA 公钥结构无效')
  }
  const rsaSequence = readSingleDerNode(bitString.value.slice(1), 0x30)
  const modulusNode = readDerNode(rsaSequence, 0)
  const exponentNode = readDerNode(rsaSequence, modulusNode.end)
  if (modulusNode.tag !== 0x02 || exponentNode.tag !== 0x02 || exponentNode.end !== rsaSequence.length) {
    throw new Error('RSA 公钥结构无效')
  }
  const modulusBytes = modulusNode.value[0] === 0 ? modulusNode.value.slice(1) : modulusNode.value
  if (modulusBytes.length < 128 || exponentNode.value.length === 0) throw new Error('RSA 公钥参数无效')
  return {
    modulus: bytesToBigInt(modulusBytes),
    exponent: bytesToBigInt(exponentNode.value),
    modulusLength: modulusBytes.length,
  }
}

export function encryptPasswordWithOaepFallback(
  password: string,
  publicKeyPem: string,
  randomBytes: RandomBytes = secureRandomBytes,
): string {
  const key = parseRsaPublicKey(publicKeyPem)
  const message = new TextEncoder().encode(password)
  const hashLength = 32
  if (message.length > key.modulusLength - (2 * hashLength) - 2) {
    throw new Error('密码长度超出 RSA-OAEP 限制')
  }
  const padding = new Uint8Array(key.modulusLength - message.length - (2 * hashLength) - 2)
  const dataBlock = concatenate(sha256(new Uint8Array()), padding, new Uint8Array([1]), message)
  const seed = randomBytes(hashLength)
  if (!(seed instanceof Uint8Array) || seed.length !== hashLength) throw new Error('安全随机数无效')
  const maskedDataBlock = xor(dataBlock, mgf1(seed, key.modulusLength - hashLength - 1))
  const maskedSeed = xor(seed, mgf1(maskedDataBlock, hashLength))
  const encodedMessage = concatenate(new Uint8Array([0]), maskedSeed, maskedDataBlock)
  const ciphertext = modularExponent(bytesToBigInt(encodedMessage), key.exponent, key.modulus)
  return bytesToBase64(bigIntToFixedBytes(ciphertext, key.modulusLength))
}

export default {
  getPublicKey,
  encryptPassword,
  encryptPasswordWithOaepFallback,
  canUseLoopbackPlaintextLogin,
}
