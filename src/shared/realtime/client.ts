import { createDownloadTicketApi, createWsTicketApi } from "@/shared/api/auth"
import { createNodeWsTicketApi } from "@/shared/api/node_manager"
import type { NodeWsTicketRequest } from "@/types/auth"

const activeClients = new Set<BrowserRealtimeClient>()
const DEFAULT_WS_RECONNECT_DELAY_MS = 3000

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
    private readonly urlResolver: () => Promise<string>,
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
    const ceiling = Math.min(30_000, this.reconnectDelayMs * 2 ** (this.reconnectAttempts - 1))
    const delay = Math.ceil(ceiling * (0.75 + Math.random() * 0.25))
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null
      try {
        const nextUrl = await this.urlResolver()
        if (this.closed) return
        this.replaceSocket(new WebSocket(nextUrl))
      } catch (err) {
        console.error("WebSocket reconnect auth failed", err)
        this.reconnecting = false
        this.scheduleReconnect()
        return
      }
      this.reconnecting = false
    }, delay)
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

/** 节点实时监控 WebSocket URL（Go 网关桥接端点）。 */
export const getNodeLiveWebSocketUrl = (nodeUuid: string): string => (
  `${getWebSocketBaseUrl()}/ws/node/live/${encodeURIComponent(nodeUuid)}/`
)

/** 终端独立 WebSocket URL（Go 网关桥接端点）。 */
export const getTerminalWebSocketUrl = (nodeUuid: string): string => (
  `${getWebSocketBaseUrl()}/ws/node/terminal/${encodeURIComponent(nodeUuid)}/`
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

const resolveGatewayWsUrl = (nodeUuid: string, kind: NodeWsTicketRequest["kind"], rawWsUrl?: string, ticket?: string): string => {
  const fallbackBase = kind === "terminal"
    ? getTerminalWebSocketUrl(nodeUuid)
    : getNodeLiveWebSocketUrl(nodeUuid)
  const trimmed = String(rawWsUrl || "").trim()
  let resolved: string
  if (!trimmed) {
    resolved = fallbackBase
  } else if (/^wss?:\/\//i.test(trimmed)) {
    resolved = trimmed
  } else if (/^https?:\/\//i.test(trimmed)) {
    resolved = trimmed.replace(/^http/i, "ws")
  } else {
    resolved = `${getWebSocketBaseUrl()}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`
  }
  if (ticket && !/[?&](?:ws_)?ticket=/.test(resolved)) {
    resolved = appendQuery(resolved, "ticket", ticket)
  }
  return resolved
}

/**
 * 向 Panel 申请一次性节点 WebSocket 票据，并解析出可直连 Go 网关的 WS URL。
 */
export const createNodeWsUrl = async (
  nodeUuid: string,
  payload: NodeWsTicketRequest,
  retryOptions: WsTicketRetryOptions = {},
): Promise<string> => {
  const maxAttempts = Math.max(1, normalizeAttemptLimit(retryOptions.maxAttempts, 1))
  const retryDelayMs = normalizePositiveDelay(retryOptions.retryDelayMs)

  let attempts = 0
  while (attempts < maxAttempts) {
    attempts += 1
    try {
      const res = await createNodeWsTicketApi(nodeUuid, payload)
      const ticket = res?.data?.ticket
      const wsUrl = res?.data?.ws_url
      if (!ticket && !wsUrl) throw new Error("Node WebSocket ticket missing")
      return resolveGatewayWsUrl(nodeUuid, payload.kind, wsUrl, ticket)
    } catch (err) {
      if (attempts >= maxAttempts) throw err
      await wait(retryDelayMs)
    }
  }
  throw new Error("Node WebSocket ticket missing")
}

export const createWebSocket = async (url: string, config: WebSocketConfig = {}): Promise<RealtimeClient> => {
  const maxReconnectAttempts = normalizeAttemptLimit(config.maxReconnectAttempts, 5)
  const reconnectDelayMs = normalizePositiveDelay(config.reconnectDelayMs)
  const authMaxAttempts = config.autoReconnect
    ? (maxReconnectAttempts === Infinity ? Infinity : maxReconnectAttempts + 1)
    : 1

  const wsUrl = await createWsUrl(url, { maxAttempts: authMaxAttempts, retryDelayMs: reconnectDelayMs })
  return new BrowserRealtimeClient(
    new WebSocket(wsUrl),
    () => createWsUrl(url),
    config,
    maxReconnectAttempts,
    reconnectDelayMs,
  )
}

/**
 * 使用一次性票据连接 Go 网关的节点 WebSocket（/ws/node/live/ 或 /ws/node/terminal/），
 * 并在每次断线重连时自动重新申请新票据。
 */
export const createNodeWebSocket = async (
  nodeUuid: string,
  payload: NodeWsTicketRequest,
  config: WebSocketConfig = {},
): Promise<RealtimeClient> => {
  const maxReconnectAttempts = normalizeAttemptLimit(config.maxReconnectAttempts, 5)
  const reconnectDelayMs = normalizePositiveDelay(config.reconnectDelayMs)
  const authMaxAttempts = config.autoReconnect
    ? (maxReconnectAttempts === Infinity ? Infinity : maxReconnectAttempts + 1)
    : 1

  const wsUrl = await createNodeWsUrl(nodeUuid, payload, { maxAttempts: authMaxAttempts, retryDelayMs: reconnectDelayMs })
  return new BrowserRealtimeClient(
    new WebSocket(wsUrl),
    () => createNodeWsUrl(nodeUuid, payload),
    config,
    maxReconnectAttempts,
    reconnectDelayMs,
  )
}

export const withWsTicket = (url: string): Promise<string> => createWsUrl(url)
export const withAccessToken = withWsTicket

export const withDownloadTicket = async (url: string): Promise<string> => {
  const res = await createDownloadTicketApi()
  const ticket = res?.data?.ticket
  if (!ticket) throw new Error("Download ticket missing")
  return appendQuery(url, "download_ticket", ticket)
}

export const closeWebSocket = (): void => {
  for (const client of Array.from(activeClients)) client.close()
}
