export interface PresignedUploadOptions {
  objectKey: string
  signal?: AbortSignal
}

type UploadErrorCode = 'PLUGIN_UPLOAD_TARGET_DENIED' | 'PLUGIN_UPLOAD_INVALID_BODY' | 'PLUGIN_UPLOAD_FAILED' | 'PLUGIN_UPLOAD_ABORTED'

export class PluginUploadError extends Error {
  constructor(readonly code: UploadErrorCode, readonly status: number | null = null) {
    super(code)
    this.name = 'PluginUploadError'
  }
}

const QUERY_KEYS = new Set([
  'X-Amz-Algorithm', 'X-Amz-Credential', 'X-Amz-Date', 'X-Amz-Expires',
  'X-Amz-SignedHeaders', 'X-Amz-Signature', 'X-Amz-Security-Token', 'X-Amz-Content-Sha256',
])

// Panel 票据代理路径（S3 本地模式替代预签名）：/api/s3/storage/object/<ticket>。
// 票据为 `<base64url(payload)>.<base64url(hmac)>`，两段都可能含 `.`（apps/s3_storage/tickets.py），
// 因此字符集必须包含点——缺少点会把合法票据当成 SigV4 目标并直接拒绝。
const PANEL_TICKET_PATH = /^\/api\/s3\/storage\/object\/([A-Za-z0-9_.-]{16,512})$/

function denied(): never {
  throw new PluginUploadError('PLUGIN_UPLOAD_TARGET_DENIED')
}

function uploadTarget(pluginId: string | null, value: string, objectKey: string): { url: string; signedHost: string; panelTicket?: boolean } {
  if (!pluginId || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(pluginId) || pluginId === '..') denied()
  if (typeof value !== 'string' || value.length > 8192 || /[\s\\\u0000-\u001f\u007f]/.test(value)) denied()
  // 本地存储模式的票据由 Panel 以站内相对路径下发（同源，浏览器直接 PUT）；
  // 这里先按相对路径形态识别，避免被下面的绝对 URL 规则当成非法目标。
  const relativeTicket = value.match(/^(\/api\/s3\/storage\/object\/[A-Za-z0-9_.-]{16,512})(\?[^#]*)?$/)
  if (relativeTicket) {
    if (typeof objectKey !== 'string' || !objectKey) denied()
    return { url: relativeTicket[1] + (relativeTicket[2] || ''), signedHost: '', panelTicket: true }
  }
  const raw = value.match(/^https?:\/\/[^/?#]+(\/[^?#]*)(\?[^#]*)?$/)
  if (!raw) denied()
  let parsed: URL
  try { parsed = new URL(value) } catch { return denied() }
  if (parsed.username || parsed.password || parsed.hash || parsed.pathname !== raw[1]) denied()
  let path: string
  try { path = decodeURIComponent(parsed.pathname) } catch { return denied() }
  if (/[\\%?#\u0000-\u001f\u007f]/.test(path) || /%2f|%5c/i.test(parsed.pathname)) denied()

  // 本地存储模式的 Panel 票据 URL：无 SigV4 查询参数，安全性由票据自身
  // （绑定 bucket+key、短 TTL、HMAC 签名）保证；仅校验路径形态与同源。
  const ticketMatch = path.match(PANEL_TICKET_PATH)
  if (ticketMatch && !parsed.pathname.startsWith('/minio/')) {
    if (typeof objectKey !== 'string' || !objectKey) denied()
    return { url: parsed.pathname + parsed.search, signedHost: parsed.host, panelTicket: true }
  }

  const usesProxyPrefix = parsed.pathname.startsWith('/minio/')
  const objectPath = usesProxyPrefix ? path.slice('/minio'.length) : path
  const segments = objectPath.split('/').slice(1)
  if (segments.length < 4 || segments.some(segment => !segment || segment === '.' || segment === '..')) denied()
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(segments[0]) || segments[1] !== 'plugin' || segments[2] !== pluginId) denied()
  if (typeof objectKey !== 'string' || segments.slice(3).join('/') !== objectKey) denied()
  const query = parsed.searchParams
  for (const key of query.keys()) {
    if (!QUERY_KEYS.has(key) || query.getAll(key).length !== 1) denied()
  }
  if (query.get('X-Amz-Algorithm') !== 'AWS4-HMAC-SHA256'
    || !/^[a-zA-Z0-9_-]{1,128}\/\d{8}\/[a-zA-Z0-9_-]{1,64}\/s3\/aws4_request$/.test(query.get('X-Amz-Credential') || '')
    || !/^\d{8}T\d{6}Z$/.test(query.get('X-Amz-Date') || '')
    || !/^[1-9]\d{0,5}$/.test(query.get('X-Amz-Expires') || '')
    || Number(query.get('X-Amz-Expires')) > 604800
    || !['host', 'content-type;host'].includes(query.get('X-Amz-SignedHeaders') || '')
    || !/^[a-f0-9]{64}$/.test(query.get('X-Amz-Signature') || '')) denied()
  const checksum = query.get('X-Amz-Content-Sha256')
  if (checksum !== null && checksum !== 'UNSIGNED-PAYLOAD' && !/^[a-f0-9]{64}$/.test(checksum)) denied()
  const proxyPath = usesProxyPrefix ? parsed.pathname : '/minio' + parsed.pathname
  return { url: proxyPath + parsed.search, signedHost: parsed.host }
}

export async function putPluginPresigned(
  pluginId: string | null,
  url: string,
  body: Blob,
  options: PresignedUploadOptions,
): Promise<void> {
  if (!options || Object.keys(options).some(key => key !== 'signal' && key !== 'objectKey')
    || (options.signal !== undefined && !(options.signal instanceof AbortSignal))) denied()
  const target = uploadTarget(pluginId, url, options.objectKey)
  if (!(body instanceof Blob) || body.size <= 0) throw new PluginUploadError('PLUGIN_UPLOAD_INVALID_BODY')
  if (options.signal?.aborted) throw new PluginUploadError('PLUGIN_UPLOAD_ABORTED')
  let response: Response
  try {
    response = await globalThis.fetch(target.url, {
      method: 'PUT', body, signal: options.signal,
      credentials: 'omit', mode: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
      // 票据代理模式不需要预签名 Host 头（端点自身校验票据）。
      headers: target.panelTicket
        ? { 'Content-Type': 'application/octet-stream' }
        : { 'Content-Type': 'application/octet-stream', 'X-Minio-Presigned-Host': target.signedHost },
    })
  } catch {
    throw new PluginUploadError(options.signal?.aborted ? 'PLUGIN_UPLOAD_ABORTED' : 'PLUGIN_UPLOAD_FAILED')
  }
  if (options.signal?.aborted) throw new PluginUploadError('PLUGIN_UPLOAD_ABORTED')
  if (response.redirected || !response.ok) throw new PluginUploadError('PLUGIN_UPLOAD_FAILED', response.status)
}
