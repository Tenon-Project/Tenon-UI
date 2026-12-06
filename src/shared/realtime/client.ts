import { createDownloadTicketApi, createWsTicketApi, fetchWsSigningKeyApi } from "@/shared/api/auth"
import { hmac } from "@noble/hashes/hmac.js"
import { sha512 } from "@noble/hashes/sha2.js"
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js"
import { isValidJwtFormat, tokenStorage } from "@/shared/auth/tokenStorage"

const activeClients = new Set<BrowserRealtimeClient>()
const DEFAULT_WS_RECONNECT_DELAY_MS = 3000

const NODE_CONTROL_SIGNED_ACTIONS = new Set([
  "terminal:login",
  "terminal:input",
  "terminal:resize",
  "terminal:close",
  "node_file:list",
  "node_file:read",
  "node_file:write",
  "node_file:mkdir",
  "node_file:delete",
  "node_file:rename",
  "node_file:chmod",
  "node_file:upload",
  "process_list:kill",
  "docker:request",
  "remote_desktop:create",
])

export interface RealtimeClient {
  readonly readyState: number
  send(data: string): void
  sendJson(data: unknown): void
  onMessage(handler: (event: MessageEvent) => void): void
  offMessage(handler: (event: MessageEvent) => void): void
  close(): void
}

export interface WebSocketConfig {
  onopen?: (client: RealtimeClient) => void
  onmessage?: (event: MessageEvent, client: RealtimeClient) => void
  onclose?: (client: RealtimeClient) => void
  onerror?: (client: RealtimeClient) => void
  autoReconnect?: boolean
  maxReconnectAttempts?: number
  /** 断线或票据申请失败后的重试间隔，默认 3000ms。 */
  reconnectDelayMs?: number
}

export interface WsTicketRetryOptions {
  /** 票据申请最大尝试次数；Infinity 表示持续重试。 */
  maxAttempts?: number
  /** 两次票据申请之间的等待时间，默认 3000ms。 */
  retryDelayMs?: number
}

class BrowserRealtimeClient implements RealtimeClient {
  private ws: WebSocket
  private readonly messageHandlers = new Set<(event: MessageEvent) => void>()
  private closed = false
  private reconnecting = false
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null

  constructor(
    ws: WebSocket,
    private readonly url: string,
    private readonly config: WebSocketConfig = {},
    private readonly maxReconnectAttempts = 5,
    private readonly reconnectDelayMs = DEFAULT_WS_RECONNECT_DELAY_MS,
  ) {
    this.ws = ws
    this.bind()
    activeClients.add(this)
  }

  get readyState(): number {
    return this.ws.readyState
  }

  replaceSocket(ws: WebSocket) {
    this.unbind()
    this.ws = ws
    this.bind()
  }

  send(data: string): void {
    this.ws.send(data)
  }

  sendJson(data: unknown): void {
    this.send(JSON.stringify(data))
  }

  onMessage(handler: (event: MessageEvent) => void): void {
    this.messageHandlers.add(handler)
  }

  offMessage(handler: (event: MessageEvent) => void): void {
    this.messageHandlers.delete(handler)
  }

  close(): void {
    this.closed = true
    this.clearReconnectTimer()
    this.unbind()
    this.ws.close()
    activeClients.delete(this)
  }

  private readonly handleOpen = () => {
    this.reconnectAttempts = 0
    this.reconnecting = false
    this.config.onopen?.(this)
  }

  private readonly handleMessage = (event: MessageEvent) => {
    this.config.onmessage?.(event, this)
    for (const handler of this.messageHandlers) handler(event)
  }

  private readonly handleClose = () => {
    this.config.onclose?.(this)
    this.scheduleReconnect()
  }

  private readonly handleError = () => {
    this.config.onerror?.(this)
    this.scheduleReconnect()
  }

  private bind() {
    this.ws.addEventListener("open", this.handleOpen)
    this.ws.addEventListener("message", this.handleMessage)
    this.ws.addEventListener("close", this.handleClose)
    this.ws.addEventListener("error", this.handleError)
  }

  private unbind() {
    this.ws.removeEventListener("open", this.handleOpen)
    this.ws.removeEventListener("message", this.handleMessage)
    this.ws.removeEventListener("close", this.handleClose)
    this.ws.removeEventListener("error", this.handleError)
  }

  private scheduleReconnect() {
    if (
      !this.config.autoReconnect ||
      this.closed ||
      this.reconnecting ||
      this.reconnectAttempts >= this.maxReconnectAttempts
    ) return
    this.reconnecting = true
    this.reconnectAttempts += 1
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null
      try {
        const nextUrl = await createWsUrl(this.url)
        this.replaceSocket(new WebSocket(nextUrl))
      } catch (err) {
        console.error("WebSocket reconnect auth failed", err)
        this.reconnecting = false
        this.scheduleReconnect()
        return
      }
      this.reconnecting = false
    }, this.reconnectDelayMs)
  }

  private clearReconnectTimer() {
    if (!this.reconnectTimer) return
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.reconnecting = false
  }
}

export const getWebSocketBaseUrl = (): string => {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
  return `${protocol}//${window.location.host}`
}

export const getNodeControlWebSocketUrl = (nodeUuid: string): string => (
  `${getWebSocketBaseUrl()}/ws/node/node_control/${encodeURIComponent(nodeUuid)}/`
)

/** 终端独立 WebSocket URL（per-tab 独立连接） */
export const getTerminalWebSocketUrl = (nodeUuid: string): string => (
  `${getWebSocketBaseUrl()}/ws/node/terminal/${encodeURIComponent(nodeUuid)}/`
)

const stableStringify = (value: unknown): string => {
  if (value === null || typeof value !== "object") return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`
}

const randomNonce = (): string => {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
}

const signNodeControlPayload = (secret: string, action: string, payload: unknown) => {
  const timestamp = String(Date.now() / 1000)
  const nonce = randomNonce()
  const payloadHash = bytesToHex(sha512(utf8ToBytes(stableStringify(payload))))
  const message = `${action}:${timestamp}:${nonce}:${payloadHash}`
  return {
    timestamp,
    nonce,
    signature: bytesToHex(hmac(sha512, utf8ToBytes(secret), utf8ToBytes(message))),
  }
}

export const attachNodeControlSigning = (ws: WebSocket): WebSocket => {
  let signingKey = ""
  const originalSend = ws.send.bind(ws)
  /**
   * 签名密钥就绪前发出的关键动作。
   *
   * 建连后签名会话是异步取回的（先等服务端 `security:signing_session`，
   * 再用其中的票据换密钥）。面板首屏往往在这一步之前就发起列表请求，
   * 直接抛错会把首屏数据整批丢掉，界面停在空态直到用户手动刷新。
   * 因此按到达顺序暂存，密钥就绪后补发；连接关闭时清空，避免串会话。
   */
  const queued: string[] = []
  let closed = false

  const sendSigned = (raw: string): void => {
    const message = JSON.parse(raw) as Record<string, unknown>
    const action = typeof message?.action === "string" ? message.action : ""
    const payload = message.data === undefined ? {} : message.data
    originalSend(JSON.stringify({
      ...message,
      _sign: signNodeControlPayload(signingKey, action, payload),
    }))
  }

  ws.addEventListener("message", (event) => {
    try {
      const message = JSON.parse(String(event.data || "{}"))
      if (message?.action === "security:signing_session" && typeof message?.data?.token === "string") {
        // Fetch the actual signing key from the authenticated REST endpoint.
        // The key never travels over the WebSocket channel.
        fetchWsSigningKeyApi(message.data.token).then((res) => {
          const key = res?.data?.key
          if (typeof key === "string") {
            signingKey = key
            flushQueue()
          }
        }).catch((err) => {
          console.error("Failed to fetch WS signing key", err)
          queued.length = 0
        })
      }
    } catch {
      // Ignore non-JSON frames; normal handlers will surface parse errors where needed.
    }
  })

  const flushQueue = (): void => {
    if (!signingKey || closed) return
    const pending = queued.splice(0, queued.length)
    for (const raw of pending) {
      try {
        sendSigned(raw)
      } catch (error) {
        console.error("Failed to flush queued node control message", error)
      }
    }
  }

  ws.addEventListener("close", () => {
    closed = true
    queued.length = 0
  })

  ws.send = ((data: Parameters<WebSocket["send"]>[0]) => {
    if (typeof data !== "string") {
      originalSend(data)
      return
    }
    let message: Record<string, unknown>
    try {
      message = JSON.parse(data)
    } catch {
      originalSend(data)
      return
    }
    const action = typeof message?.action === "string" ? message.action : ""
    if (!NODE_CONTROL_SIGNED_ACTIONS.has(action)) {
      originalSend(data)
      return
    }
    if (!signingKey) {
      if (closed) {
        throw new Error(`Node control socket closed before signing key was available for ${action}`)
      }
      queued.push(data)
      return
    }
    sendSigned(data)
  }) as WebSocket["send"]

  return ws
}

export const createSignedNodeControlWebSocket = (url: string): WebSocket => (
  attachNodeControlSigning(new WebSocket(url))
)

const appendQuery = (url: string, key: string, value: string): string => {
  const separator = url.includes("?") ? "&" : "?"
  return `${url}${separator}${key}=${encodeURIComponent(value)}`
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const normalizeAttemptLimit = (value: number | undefined, fallback: number): number => {
  if (value === Infinity) return Infinity
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.floor(value))
}

const normalizePositiveDelay = (value: number | undefined): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_WS_RECONNECT_DELAY_MS
  return Math.max(0, Math.floor(value))
}

const wsPathFromUrl = (url: string): string => {
  try {
    return new URL(url, window.location.origin).pathname
  } catch {
    const path = url.split("?")[0] || ""
    return path.startsWith("/") ? path : ""
  }
}

const createWsUrlOnce = async (url: string): Promise<string> => {
  const res = await createWsTicketApi({ path: wsPathFromUrl(url) })
  const ticket = res?.data?.ticket
  if (!ticket) throw new Error("WebSocket ticket missing")
  return appendQuery(url, "ws_ticket", ticket)
}

export const createWsUrl = async (url: string, retryOptions: WsTicketRetryOptions = {}): Promise<string> => {
  const maxAttempts = Math.max(1, normalizeAttemptLimit(retryOptions.maxAttempts, 1))
  const retryDelayMs = normalizePositiveDelay(retryOptions.retryDelayMs)

  let attempts = 0
  while (attempts < maxAttempts) {
    attempts += 1
    try {
      return await createWsUrlOnce(url)
    } catch (err) {
      if (attempts >= maxAttempts) throw err
      await wait(retryDelayMs)
    }
  }
  throw new Error("WebSocket ticket missing")
}

export const createWebSocket = async (url: string, config: WebSocketConfig = {}): Promise<RealtimeClient> => {
  const maxReconnectAttempts = normalizeAttemptLimit(config.maxReconnectAttempts, 5)
  const reconnectDelayMs = normalizePositiveDelay(config.reconnectDelayMs)
  const authMaxAttempts = config.autoReconnect
    ? (maxReconnectAttempts === Infinity ? Infinity : maxReconnectAttempts + 1)
    : 1

  const wsUrl = await createWsUrl(url, { maxAttempts: authMaxAttempts, retryDelayMs: reconnectDelayMs })
  return new BrowserRealtimeClient(new WebSocket(wsUrl), url, config, maxReconnectAttempts, reconnectDelayMs)
}

export const withWsTicket = (url: string): Promise<string> => createWsUrl(url)
export const withAccessToken = withWsTicket

/**
 * 用 access token 而非一次性票据建立 WebSocket 连接。
 *
 * 票据（ws_ticket）只有 60 秒有效期，且服务端在每条入站消息前都会重验：
 * 持票据的连接一旦超过有效期，任何一次上行消息都会被判为无效并关闭，
 * 表现为长连接每隔一分钟左右断一次。用 access token 建连后，服务端会保存
 * 原始 token 并对每条消息做真正的 token 校验（黑名单、登录会话、权限），
 * 不再受票据短有效期影响。
 *
 * 读取不到 token 时回退到票据，保证未登录或存储异常时行为不变。
 *
 * @param url WebSocket 地址。
 * @returns 带查询参数的可直接连接的地址。
 */
export const createAccessTokenWsUrl = async (url: string): Promise<string> => {
  const accessToken = tokenStorage.getAccess()
  if (accessToken && isValidJwtFormat(accessToken)) {
    return appendQuery(url, "token", accessToken)
  }
  return createWsUrl(url)
}

export const withDownloadTicket = async (url: string): Promise<string> => {
  const res = await createDownloadTicketApi()
  const ticket = res?.data?.ticket
  if (!ticket) throw new Error("Download ticket missing")
  return appendQuery(url, "download_ticket", ticket)
}

export const closeWebSocket = (): void => {
  for (const client of Array.from(activeClients)) client.close()
}
