import { createWsTicketApi } from "@/shared/api/auth"
import { SseEventDeduplicator } from "@/shared/realtime/sseEventDedupe"

/** SSE 端点路径（与后端 MESSAGE_STREAM_PATH 一致） */
export const MESSAGE_STREAM_PATH = "/api/messages/stream/sse"
/** SSE 事件类型（与后端 MESSAGE_STREAM_EVENT 一致） */
export const MESSAGE_STREAM_EVENT = "message.notify"
/** ws_ticket purpose（与后端 MESSAGE_STREAM_PURPOSE 一致） */
export const MESSAGE_STREAM_PURPOSE = "message_stream"

export interface MessageStreamTicket {
  url: string
  expires_at: number
}

/** 站内信通知事件载荷 */
export interface MessageNotifyEvent {
  type: "newMessage" | "unread"
  data: number
  _sse_event_id?: string
  [key: string]: unknown
}

export type MessageNotifyHandler = (event: MessageNotifyEvent) => void
export type MessageStreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "closed" | "failed"
export type MessageStreamStatusHandler = (status: MessageStreamStatus) => void

export interface MessageNotificationStreamClientOptions {
  fetchTicket?: () => Promise<MessageStreamTicket>
  onError?: (error: Error) => void
  onStatus?: MessageStreamStatusHandler
  maxReconnectAttempts?: number
  reconnectBaseDelayMs?: number
  reconnectMaxDelayMs?: number
  /** 快速重试耗尽后，进入恢复阶段的固定重试间隔（毫秒）；默认 30000 */
  recoveryIntervalMs?: number
}

const DEFAULTS = {
  maxReconnectAttempts: 5,
  reconnectBaseDelayMs: 1000,
  reconnectMaxDelayMs: 30000,
  recoveryIntervalMs: 30000,
}

const AUTH_ERROR_CODES = new Set([
  "NOT_AUTHENTICATED",
  "TOKEN_MISSING",
  "TOKEN_EXPIRED",
  "TOKEN_INVALID",
  "TOKEN_REVOKED",
])

const isAuthenticationError = (error: unknown): boolean => {
  const response = (error as { response?: { status?: number, data?: { code?: string } } })?.response
  const status = Number(response?.status)
  if (status === 401 || status === 403) return true
  const code = String(response?.data?.code || "")
  return AUTH_ERROR_CODES.has(code)
}

const appendQuery = (url: string, key: string, value: string): string => {
  const separator = url.includes("?") ? "&" : "?"
  return `${url}${separator}${key}=${encodeURIComponent(value)}`
}

/** 解析 SSE 事件数据，校验 {type, data} 结构 */
const safeParseEvent = (raw: string): MessageNotifyEvent | null => {
  try {
    const parsed = JSON.parse(raw)
    if (
      parsed
      && typeof parsed === "object"
      && (parsed.type === "newMessage" || parsed.type === "unread")
      && typeof parsed.data === "number"
    ) {
      return parsed as MessageNotifyEvent
    }
  } catch {
    // 忽略格式错误的数据帧
  }
  return null
}

const toAbsoluteUrl = (url: string): string => {
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url
  }
  if (typeof window !== "undefined" && window.location) {
    return new URL(url, window.location.origin).toString()
  }
  return url
}

/** 获取站内信 SSE 订阅票据 */
export const fetchMessageStreamTicket = async (): Promise<MessageStreamTicket> => {
  const res = await createWsTicketApi({
    purpose: MESSAGE_STREAM_PURPOSE,
    path: MESSAGE_STREAM_PATH,
  })
  const ticket = res?.data?.ticket
  const expires = Number(res?.data?.expires ?? 0)
  if (!ticket) {
    throw new Error("Message stream ticket missing")
  }
  return {
    url: appendQuery(MESSAGE_STREAM_PATH, "ws_ticket", ticket),
    expires_at: Number.isFinite(expires) && expires > 0 ? expires : Math.floor(Date.now() / 1000) + 30,
  }
}

/** 站内信通知 SSE 客户端 — 替代原 ws/message WebSocket 连接 */
export class MessageNotificationStreamClient {
  private status: MessageStreamStatus = "idle"
  private sse: EventSource | null = null
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private explicitlyClosed = false
  private connectionGeneration = 0
  private readonly eventDeduplicator = new SseEventDeduplicator()
  private readonly handlers = new Set<MessageNotifyHandler>()
  private readonly options: {
    fetchTicket: () => Promise<MessageStreamTicket>
    onError?: (error: Error) => void
    onStatus?: MessageStreamStatusHandler
    maxReconnectAttempts: number
    reconnectBaseDelayMs: number
    reconnectMaxDelayMs: number
    recoveryIntervalMs: number
  }

  constructor(options: MessageNotificationStreamClientOptions = {}) {
    this.options = {
      fetchTicket: options.fetchTicket ?? fetchMessageStreamTicket,
      onError: options.onError,
      onStatus: options.onStatus,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULTS.maxReconnectAttempts,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULTS.reconnectBaseDelayMs,
      reconnectMaxDelayMs: options.reconnectMaxDelayMs ?? DEFAULTS.reconnectMaxDelayMs,
      recoveryIntervalMs: options.recoveryIntervalMs ?? DEFAULTS.recoveryIntervalMs,
    }
  }

  get currentStatus(): MessageStreamStatus {
    return this.status
  }

  onEvent(handler: MessageNotifyHandler): void {
    this.handlers.add(handler)
  }

  offEvent(handler: MessageNotifyHandler): void {
    this.handlers.delete(handler)
  }

  async connect(): Promise<void> {
    this.connectionGeneration += 1
    this.explicitlyClosed = false
    this.reconnectAttempts = 0
    await this.openOnce()
  }

  close(): void {
    this.connectionGeneration += 1
    this.explicitlyClosed = true
    this.clearReconnectTimer()
    this.teardownTransport()
    this.setStatus("closed")
  }

  private async openOnce(): Promise<void> {
    const generation = this.connectionGeneration
    this.setStatus(this.reconnectAttempts === 0 ? "connecting" : "reconnecting")
    let ticket: MessageStreamTicket
    try {
      ticket = await this.options.fetchTicket()
    } catch (err) {
      if (this.explicitlyClosed || generation !== this.connectionGeneration) return
      const error = err instanceof Error ? err : new Error(String(err))
      this.emitError(error)
      if (isAuthenticationError(err)) {
        this.clearReconnectTimer()
        this.setStatus("failed")
        return
      }
      this.scheduleReconnect()
      return
    }
    if (this.explicitlyClosed || generation !== this.connectionGeneration) return
    if (!ticket || typeof ticket.url !== "string" || !ticket.url) {
      this.emitError(new Error("fetchTicket returned invalid ticket"))
      this.scheduleReconnect()
      return
    }

    const url = toAbsoluteUrl(ticket.url)
    this.teardownTransport()
    try {
      const source = new EventSource(url)
      this.sse = source
      const handleEvent = (event: Event) => {
        if (this.explicitlyClosed || source !== this.sse) return
        const parsed = safeParseEvent(String((event as MessageEvent<string>).data ?? ""))
        if (parsed) {
          this.dispatchEvent(parsed)
        }
      }
      source.addEventListener(MESSAGE_STREAM_EVENT, handleEvent as EventListener)
      source.addEventListener("message", handleEvent as EventListener)
      source.addEventListener("open", () => {
        if (this.explicitlyClosed || source !== this.sse) return
        this.reconnectAttempts = 0
        this.setStatus("open")
      })
      source.addEventListener("error", () => {
        if (this.explicitlyClosed || source !== this.sse) return
        this.emitError(new Error("EventSource transport error"))
        source.close()
        this.scheduleReconnect()
      })
    } catch (err) {
      this.emitError(err instanceof Error ? err : new Error(String(err)))
      this.scheduleReconnect()
    }
  }

  private dispatchEvent(event: MessageNotifyEvent): void {
    if (this.eventDeduplicator.isDuplicate(event)) {
      return
    }
    for (const handler of this.handlers) {
      try {
        handler(event)
      } catch (err) {
        this.emitError(err instanceof Error ? err : new Error(String(err)))
      }
    }
  }

  private emitError(error: Error): void {
    this.options.onError?.(error)
  }

  private setStatus(status: MessageStreamStatus): void {
    if (this.status === status) return
    this.status = status
    this.options.onStatus?.(status)
  }

  private teardownTransport(): void {
    if (this.sse) {
      try {
        this.sse.close()
      } catch {
        // ignore
      }
      this.sse = null
    }
  }

  private scheduleReconnect(): void {
    if (this.explicitlyClosed) return
    if (this.reconnectAttempts >= this.options.maxReconnectAttempts) {
      // 快速重试耗尽，进入恢复阶段：以固定间隔持续重试直到服务恢复
      this.setStatus("reconnecting")
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null
        // 恢复阶段每次尝试不计入快速重试次数，成功后 openOnce 会重置
        void this.openOnce()
      }, this.options.recoveryIntervalMs)
      return
    }
    this.reconnectAttempts += 1
    const delay = Math.min(
      this.options.reconnectMaxDelayMs,
      this.options.reconnectBaseDelayMs * 2 ** (this.reconnectAttempts - 1),
    )
    this.setStatus("reconnecting")
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      void this.openOnce()
    }, delay)
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer === null) return
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
  }
}

export const createMessageNotificationStreamClient = (options: MessageNotificationStreamClientOptions = {}) => (
  new MessageNotificationStreamClient(options)
)

export const __testing__ = {
  appendQuery,
  isAuthenticationError,
  safeParseEvent,
  toAbsoluteUrl,
}
