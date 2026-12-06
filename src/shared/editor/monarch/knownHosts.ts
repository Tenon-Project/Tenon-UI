/**
 * OpenSSH known_hosts 的 Monarch 词法与结构校验。
 *
 * 每一行三列：`主机[,主机] 密钥类型 base64公钥`，
 * 也允许 `@cert-authority` / `@revoked` 标记与 `#` 注释。
 *
 * 校验只做结构与编码层面的判断，不校验主机名是否等于业务期望值
 * （那属于插件侧带上下文的校验，由后端负责）。
 */
import type { EditorDiagnostic } from '../types'

/** OpenSSH 支持的密钥类型白名单。 */
const KEY_TYPE_RE = /^(ssh-ed25519|ssh-rsa|ssh-dss|ecdsa-sha2-nistp256|ecdsa-sha2-nistp384|ecdsa-sha2-nistp521|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com)$/

/** Base64 编码的公钥体。 */
const BASE64_BODY_RE = /^[A-Za-z0-9+/]+=*$/

/** 允许出现在主机列首的标记。 */
const LINE_MARKERS = new Set(['@cert-authority', '@revoked'])

/**
 * 校验 known_hosts 文本结构。
 *
 * @param value known_hosts 全文。
 * @returns 诊断列表。
 */
export function validateKnownHosts(value: string): EditorDiagnostic[] {
  const diagnostics: EditorDiagnostic[] = []
  const lines = String(value ?? '').split('\n')

  lines.forEach((raw, index) => {
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith('#')) return

    const fields = trimmed.split(/\s+/)
    const startColumn = raw.indexOf(trimmed) + 1
    const endColumn = raw.length + 1
    const report = (message: string): void => {
      diagnostics.push({
        startLineNumber: index + 1,
        startColumn,
        endLineNumber: index + 1,
        endColumn,
        message,
        severity: 'error',
      })
    }

    const hasMarker = LINE_MARKERS.has(fields[0] || '')
    const payload = hasMarker ? fields.slice(1) : fields

    if (payload.length < 3) {
      report('known_hosts 每行需要主机、密钥类型、公钥三段')
      return
    }
    if (payload.length > 3) {
      report('known_hosts 每行只允许三段，公钥后不应再有内容')
      return
    }

    const [hostField, keyType, body] = payload
    if (!hostField || hostField.startsWith('-')) {
      report('主机列不能为空或以连字符开头')
      return
    }
    if (!KEY_TYPE_RE.test(keyType)) {
      report(`不支持的密钥类型：${keyType}`)
      return
    }
    if (!BASE64_BODY_RE.test(body)) {
      report('公钥体必须是 Base64 编码')
    }
  })

  return diagnostics
}

/** known_hosts 的语言配置。 */
export const knownHostsConfiguration = {
  comments: { lineComment: '#' },
  brackets: [] as [string, string][],
  autoClosingPairs: [] as { open: string; close: string }[],
}

/** known_hosts 的 Monarch 词法定义。 */
export const knownHostsLanguage = {
  defaultToken: '',
  tokenPostfix: '.knownhosts',
  tokenizer: {
    root: [
      [/^\s*#.*$/, 'comment'],
      // Monarch 的 `@` 是属性引用前缀，正则里出现会被解析成属性名，
      // 因此这里用 `[@]` 字符类表达字面量 `@`，避免转义后仍被剥离。
      [/[@](cert-authority|revoked)/, 'keyword'],
      [/^(\[?[^\s\]]+\]?)(:(\d+))?/, ['type.identifier', 'delimiter', 'number']],
      [/ssh-ed25519|ssh-rsa|ssh-dss|ecdsa-sha2-nistp256|ecdsa-sha2-nistp384|ecdsa-sha2-nistp521/, 'keyword'],
      [/[A-Za-z0-9+/]{20,}=*/, 'string'],
      [/,/, 'delimiter'],
    ],
  },
}
