import pqcEncrypt from '@/scripts/utils/pqcEncrypt'

/**
 * 为所有用户密码写操作复用登录的 ML-KEM-1024 + AES-256-GCM (pqc1) 传输契约。
 *
 * 明文字段只保留给没有安全随机数的本机开发 WebView；生产与普通 HTTP
 * 入口一律只会收到密文字段。
 */
export async function protectPassword(
  password: string,
  plaintextField: string,
  encryptedField: string,
): Promise<Record<string, string>> {
  if (pqcEncrypt.canUseLoopbackPlaintextLogin()) {
    return { [plaintextField]: password }
  }
  const publicKeyBundle = await pqcEncrypt.getPublicKey()
  return {
    [encryptedField]: await pqcEncrypt.encryptPassword(password, publicKeyBundle),
  }
}
