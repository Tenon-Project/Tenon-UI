import rsaEncrypt from '@/scripts/utils/rsaEncrypt'

/**
 * 为所有用户密码写操作复用登录的 RSA-OAEP 传输契约。
 *
 * 明文字段只保留给没有 WebCrypto 的本机开发 WebView；生产与普通 HTTP
 * 入口一律只会收到密文字段。
 */
export async function protectPassword(
  password: string,
  plaintextField: string,
  encryptedField: string,
): Promise<Record<string, string>> {
  if (rsaEncrypt.canUseLoopbackPlaintextLogin()) {
    return { [plaintextField]: password }
  }
  const publicKey = await rsaEncrypt.getPublicKey()
  return {
    [encryptedField]: await rsaEncrypt.encryptPassword(password, publicKey),
  }
}
