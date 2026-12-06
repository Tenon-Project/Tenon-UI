import { gcm } from "@noble/ciphers/aes.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha384 } from "@noble/hashes/sha2.js";
import { ml_kem1024 } from "@noble/post-quantum/ml-kem.js";
import { getPublicKeyApi } from "@/shared/api/auth";
import type { PublicKeyResponse } from "@/types/auth";

export const PQC_ENVELOPE_VERSION = "pqc1";
export const PQC_KEM_PUBLIC_KEY_BYTES = 1568;
const PQC_HKDF_INFO = "tenon.pwd.transport.pqc1";
const KEY_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

type LocationLike = Pick<Location, "protocol" | "hostname">;
type CryptoLike = Pick<Crypto, "getRandomValues"> | undefined;
type RandomBytes = (length: number) => Uint8Array;

export interface PqcPublicKeyBundle {
  algorithm?: string;
  envelope_version: string;
  key_id: string;
  public_key: string;
  expires_at?: number;
}

/**
 * 仅在没有系统安全随机数的 http://localhost 内置 WebView 开发入口下，
 * 允许保留旧明文兼容性。拥有 getRandomValues 的环境一律强制使用 ML-KEM-1024 信封。
 */
export function canUseLoopbackPlaintextLogin(
  locationLike: LocationLike = window.location,
  cryptoApi: CryptoLike = window.crypto,
): boolean {
  return (
    locationLike.protocol === "http:"
    && locationLike.hostname === "localhost"
    && !cryptoApi?.getRandomValues
  );
}

function base64ToBytes(value: string): Uint8Array {
  const cleaned = String(value || "").replace(/\s/g, "");
  const binary = atob(cleaned);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function asciiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    out[i] = text.charCodeAt(i) & 0xff;
  }
  return out;
}

function secureRandomBytes(length: number): Uint8Array {
  const cryptoApi = window.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error("当前浏览器不支持安全随机数，无法安全加密传输密码");
  }
  return cryptoApi.getRandomValues(new Uint8Array(length));
}

export async function getPublicKey(): Promise<PqcPublicKeyBundle> {
  const res = await getPublicKeyApi();
  const data = (res?.data || {}) as Partial<PublicKeyResponse>;
  const keyId = String(data.key_id || "");
  const envelopeVersion = String(data.envelope_version || "");
  const publicKey = String(data.public_key || "");
  if (envelopeVersion !== PQC_ENVELOPE_VERSION) {
    throw new Error("服务端密码传输公钥信封版本不受支持");
  }
  if (!KEY_ID_RE.test(keyId)) {
    throw new Error("服务端密码传输 key_id 非法");
  }
  const pubBytes = base64ToBytes(publicKey);
  if (pubBytes.length !== PQC_KEM_PUBLIC_KEY_BYTES) {
    throw new Error("ML-KEM-1024 公钥长度无效");
  }
  return {
    algorithm: data.algorithm,
    envelope_version: envelopeVersion,
    key_id: keyId,
    public_key: publicKey,
    expires_at: data.expires_at,
  };
}

export async function encryptPassword(
  password: string,
  bundle: PqcPublicKeyBundle,
  randomBytes: RandomBytes = secureRandomBytes,
): Promise<string> {
  if (!bundle || bundle.envelope_version !== PQC_ENVELOPE_VERSION) {
    throw new Error("密码传输公钥版本无效");
  }
  if (!KEY_ID_RE.test(String(bundle.key_id || ""))) {
    throw new Error("密码传输 key_id 无效");
  }
  const publicKeyBytes = base64ToBytes(bundle.public_key);
  if (publicKeyBytes.length !== PQC_KEM_PUBLIC_KEY_BYTES) {
    throw new Error("ML-KEM-1024 公钥长度无效");
  }
  const { cipherText, sharedSecret } = ml_kem1024.encapsulate(publicKeyBytes);
  const aesKey = hkdf(
    sha384,
    sharedSecret,
    asciiBytes(bundle.key_id),
    asciiBytes(PQC_HKDF_INFO),
    32,
  );
  const nonce = randomBytes(12);
  if (!(nonce instanceof Uint8Array) || nonce.length !== 12) {
    throw new Error("安全随机数长度无效");
  }
  const aad = asciiBytes(`${PQC_ENVELOPE_VERSION}.${bundle.key_id}`);
  const plaintext = new TextEncoder().encode(String(password ?? ""));
  const aeadCipherText = gcm(aesKey, nonce, aad).encrypt(plaintext);
  return `${PQC_ENVELOPE_VERSION}.${bundle.key_id}.${bytesToBase64Url(cipherText)}.${bytesToBase64Url(nonce)}.${bytesToBase64Url(aeadCipherText)}`;
}

export default {
  getPublicKey,
  encryptPassword,
  canUseLoopbackPlaintextLogin,
};
