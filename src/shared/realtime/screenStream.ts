import { createWsTicketApi } from "@/shared/api/auth"
import { SseEventDeduplicator } from "@/shared/realtime/sseEventDedupe"

export const SCREEN_STREAM_PATH = "/api/screen/stream"
export const SCREEN_STREAM_EVENT = "screen_update"
export const SCREEN_STREAM_PURPOSE = "screen_stream"
export const SCREEN_REFRESH_MARKER_TYPE = "refresh"

export interface ScreenStreamTicket {
  url: string
  expires_at: number
}

export interface ScreenUpdateEvent {
  top?: Record<string, unknown>
  body?: Record<string, unknown>
  time?: string
  trends?: Record<string, unknown>
  recent_events?: unknown[]
  recent_audit?: unknown[]
  audit_heatmap?: Record<string, unknown>
  cluster_distribution?: unknown[]
  arch_distribution?: unknown[]
  _sse_event_id?: string
  [key: string]: unknown
}

/**
 * 中性刷新标记：仅提示客户端重新拉取快照，不携带任何业务数据。
 * 由后端在无 GRIP 通道时通过 SSE 频道广播。
 */
export interface ScreenRefreshMarker {
  type: typeof SCREEN_REFRESH_MARKER_TYPE
  time?: string
  _sse_event_id?: string
}

export type ScreenStreamHandler = (event: ScreenUpdateEvent) => void
export type ScreenStreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "closed" | "failed"
export type ScreenStreamStatusHandler = (status: ScreenStreamStatus) => void

export interface ScreenStreamClientOptions {
  fetchTicket?: () => Promise<ScreenStreamTicket>
  onError?: (error: Error) => void
  onStatus?: ScreenStreamStatusHandler
  maxReconnectAttempts?: number
  reconnectBaseDelayMs?: number
  reconnectMaxDelayMs?: number
}

/**
 * 判断事件是否为中性刷新标记（而非完整快照）。
 *
 * @param event SSE 解析后的事件对象
 * @returns 事件只含 `type: "refresh"` 且不携带快照字段时为 true
 */
export const isScreenRefreshEvent = (event: ScreenUpdateEvent): boolean => {
  if (event["type"] !== SCREEN_REFRESH_MARKER_TYPE) {
    return false
  }
  return event.top === undefined && event.body === undefined
}

const DEFAULTS = {
  maxReconnectAttempts: 5,
  reconnectBaseDelayMs: 1000,
  reconnectMaxDelayMs: 30000,
}

const appendQuery = (url: string, key: string, value: string): string => {
  const separator = url.includes("?") ? "&" : "?"
  return `${url}${separator}${key}=${encodeURIComponent(value)}`
}

const parseJsonPayload = (raw: string): unknown => {
  const parsed = JSON.parse(raw)
  if (typeof parsed === "string") {
    return JSON.parse(parsed)
  }
  return parsed
}

const safeParseEvent = (raw: string): ScreenUpdateEvent | null => {
  try {
    const parsed = parseJsonPayload(raw)
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as ScreenUpdateEvent
    }
  } catch {
    // ignore malformed frames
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

export const fetchScreenStreamTicket = async (): Promise<ScreenStreamTicket> => {
  const res = await createWsTicketApi({
    purpose: SCREEN_STREAM_PURPOSE,
    path: SCREEN_STREAM_PATH,
  })
  const ticket = res?.data?.ticket
  const expires = Number(res?.data?.expires ?? 0)
  if (!ticket) {
    throw new Error("Screen stream ticket missing")
  }
  return {
    url: appendQuery(SCREEN_STREAM_PATH, "ws_ticket", ticket),
    expires_at: Number.isFinite(expires) && expires > 0 ? expires : Math.floor(Date.now() / 1000) + 30,
  }
}

export class ScreenStreamClient {
  private status: ScreenStreamStatus = "idle"
  private sse: EventSource | null = null
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private explicitlyClosed = false
  private readonly eventDeduplicator = new SseEventDeduplicator()
  private readonly handlers = new Set<ScreenStreamHandler>()
  private readonly options: {
    fetchTicket: () => Promise<ScreenStreamTicket>
    onError?: (error: Error) => void
    onStatus?: ScreenStreamStatusHandler
    maxReconnectAttempts: number
    reconnectBaseDelayMs: number
    reconnectMaxDelayMs: number
  }

  constructor(options: ScreenStreamClientOptions = {}) {
    this.options = {
      fetchTicket: options.fetchTicket ?? fetchScreenStreamTicket,
      onError: options.onError,
      onStatus: options.onStatus,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULTS.maxReconnectAttempts,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULTS.reconnectBaseDelayMs,
      reconnectMaxDelayMs: options.reconnectMaxDelayMs ?? DEFAULTS.reconnectMaxDelayMs,
    }
  }

  get currentStatus(): ScreenStreamStatus {
    return this.status
  }

  onEvent(handler: ScreenStreamHandler): void {
    this.handlers.add(handler)
  }

  offEvent(handler: ScreenStreamHandler): void {
    this.handlers.delete(handler)
  }

  async connect(): Promise<void> {
    this.explicitlyClosed = false
    this.reconnectAttempts = 0
    await this.openOnce()
  }

  close(): void {
    this.explicitlyClosed = true
    this.clearReconnectTimer()
    this.teardownTransport()
    this.setStatus("closed")
  }

  private async openOnce(): Promise<void> {
    this.setStatus(this.reconnectAttempts === 0 ? "connecting" : "reconnecting")
    let ticket: ScreenStreamTicket
    try {
      ticket = await this.options.fetchTicket()
    } catch (err) {
      this.emitError(err instanceof Error ? err : new Error(String(err)))
      this.scheduleReconnect()
      return
    }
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
        const parsed = safeParseEvent(String((event as MessageEvent<string>).data ?? ""))
        if (parsed) {
          this.dispatchEvent(parsed)
        }
      }
      source.addEventListener(SCREEN_STREAM_EVENT, handleEvent as EventListener)
      source.addEventListener("message", handleEvent as EventListener)
      source.addEventListener("open", () => {
        this.reconnectAttempts = 0
        this.setStatus("open")
      })
      source.addEventListener("error", () => {
        if (this.explicitlyClosed) return
        this.emitError(new Error("EventSource transport error"))
        source.close()
        this.scheduleReconnect()
      })
    } catch (err) {
      this.emitError(err instanceof Error ? err : new Error(String(err)))
      this.scheduleReconnect()
    }
  }

  private dispatchEvent(event: ScreenUpdateEvent): void {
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

  private scheduleReconnect(): void {
    if (this.explicitlyClosed) return
    if (this.reconnectAttempts >= this.options.maxReconnectAttempts) {
      this.setStatus("failed")
      return
    }
    const delay = Math.min(
      this.options.reconnectMaxDelayMs,
      this.options.reconnectBaseDelayMs * Math.pow(2, this.reconnectAttempts),
    )
    this.reconnectAttempts += 1
    this.setStatus("reconnecting")
    this.clearReconnectTimer()
    this.reconnectTimer = setTimeout(() => {
      void this.openOnce()
    }, delay)
  }

  private teardownTransport(): void {
    if (this.sse) {
      this.sse.close()
      this.sse = null
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private emitError(error: Error): void {
    this.options.onError?.(error)
  }

  private setStatus(status: ScreenStreamStatus): void {
    this.status = status
    this.options.onStatus?.(status)
  }
}

export const createScreenStreamClient = (options: ScreenStreamClientOptions = {}) => (
  new ScreenStreamClient(options)
)
