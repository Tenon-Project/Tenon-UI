import { createWsTicketApi } from "@/shared/api/auth"
import { SseEventDeduplicator } from "@/shared/realtime/sseEventDedupe"

export const DASHBOARD_STREAM_PATH = "/api/dashboard/stream"
export const DASHBOARD_STREAM_PURPOSE = "dashboard_stream"
export const DASHBOARD_NODE_COUNT_CHANGE_EVENT = "dashboard:node_count_change"
export const DASHBOARD_ALARM_COUNT_CHANGE_EVENT = "dashboard:alarm_count_change"

export const DASHBOARD_MODULE_DATA_EVENT = "dashboard:module_data"

export interface DashboardStreamTicket {
  url: string
  expires_at: number
}

export interface DashboardNodeCountChangedEvent {
  type: typeof DASHBOARD_NODE_COUNT_CHANGE_EVENT
  total?: number
  online?: number
  offline?: number
  _sse_event_id?: string
  [key: string]: unknown
}

export interface DashboardAlarmCountChangedEvent {
  type: typeof DASHBOARD_ALARM_COUNT_CHANGE_EVENT
  total?: number
  _sse_event_id?: string
  [key: string]: unknown
}

export interface DashboardModuleDataEvent {
  type: typeof DASHBOARD_MODULE_DATA_EVENT
  configId?: number
  modules?: Record<string, unknown>
  removed?: string[]
  full?: boolean
  _sse_event_id?: string
  [key: string]: unknown
}

export type DashboardStreamEvent = DashboardNodeCountChangedEvent | DashboardAlarmCountChangedEvent | DashboardModuleDataEvent
export type DashboardStreamHandler = (event: DashboardStreamEvent) => void
export type DashboardStreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "closed" | "failed"
export type DashboardStreamStatusHandler = (status: DashboardStreamStatus) => void

export interface DashboardStreamClientOptions {
  fetchTicket?: () => Promise<DashboardStreamTicket>
  onError?: (error: Error) => void
  onStatus?: DashboardStreamStatusHandler
  maxReconnectAttempts?: number
  reconnectBaseDelayMs?: number
  reconnectMaxDelayMs?: number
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

const isKnownEventType = (type: string): type is DashboardStreamEvent["type"] => (
  type === DASHBOARD_NODE_COUNT_CHANGE_EVENT
  || type === DASHBOARD_ALARM_COUNT_CHANGE_EVENT
  || type === DASHBOARD_MODULE_DATA_EVENT
)

const parseJsonPayload = (raw: string): unknown => {
  const parsed = JSON.parse(raw)
  if (typeof parsed === "string") {
    return JSON.parse(parsed)
  }
  return parsed
}

const safeParseEvent = (raw: string, fallbackType?: DashboardStreamEvent["type"]): DashboardStreamEvent | null => {
  try {
    const parsed = parseJsonPayload(raw)
    if (!parsed || typeof parsed !== "object") {
      return null
    }
    const payload = parsed as Record<string, unknown>
    const eventType = typeof payload.type === "string" && isKnownEventType(payload.type)
      ? payload.type
      : fallbackType
    if (!eventType) {
      return null
    }
    return {
      ...payload,
      type: eventType,
    } as DashboardStreamEvent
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

export const fetchDashboardStreamTicket = async (): Promise<DashboardStreamTicket> => {
  const res = await createWsTicketApi({
    purpose: DASHBOARD_STREAM_PURPOSE,
    path: DASHBOARD_STREAM_PATH,
  })
  const ticket = res?.data?.ticket
  const expires = Number(res?.data?.expires ?? 0)
  if (!ticket) {
    throw new Error("Dashboard stream ticket missing")
  }
  return {
    url: appendQuery(DASHBOARD_STREAM_PATH, "ws_ticket", ticket),
    expires_at: Number.isFinite(expires) && expires > 0 ? expires : Math.floor(Date.now() / 1000) + 30,
  }
}

export class DashboardStreamClient {
  private status: DashboardStreamStatus = "idle"
  private sse: EventSource | null = null
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private explicitlyClosed = false
  private readonly eventDeduplicator = new SseEventDeduplicator()
  private readonly handlers = new Set<DashboardStreamHandler>()
  private readonly options: {
    fetchTicket: () => Promise<DashboardStreamTicket>
    onError?: (error: Error) => void
    onStatus?: DashboardStreamStatusHandler
    maxReconnectAttempts: number
    reconnectBaseDelayMs: number
    reconnectMaxDelayMs: number
  }

  constructor(options: DashboardStreamClientOptions = {}) {
    this.options = {
      fetchTicket: options.fetchTicket ?? fetchDashboardStreamTicket,
      onError: options.onError,
      onStatus: options.onStatus,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULTS.maxReconnectAttempts,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULTS.reconnectBaseDelayMs,
      reconnectMaxDelayMs: options.reconnectMaxDelayMs ?? DEFAULTS.reconnectMaxDelayMs,
    }
  }

  get currentStatus(): DashboardStreamStatus {
    return this.status
  }

  onEvent(handler: DashboardStreamHandler): void {
    this.handlers.add(handler)
  }

  offEvent(handler: DashboardStreamHandler): void {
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
    let ticket: DashboardStreamTicket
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
      const handleTypedEvent = (eventType: DashboardStreamEvent["type"]) => (event: Event) => {
        const parsed = safeParseEvent(String((event as MessageEvent<string>).data ?? ""), eventType)
        if (parsed) {
          this.dispatchEvent(parsed)
        }
      }
      const handleMessage = (event: Event) => {
        const parsed = safeParseEvent(String((event as MessageEvent<string>).data ?? ""))
        if (parsed) {
          this.dispatchEvent(parsed)
        }
      }
      source.addEventListener(DASHBOARD_NODE_COUNT_CHANGE_EVENT, handleTypedEvent(DASHBOARD_NODE_COUNT_CHANGE_EVENT))
      source.addEventListener(DASHBOARD_ALARM_COUNT_CHANGE_EVENT, handleTypedEvent(DASHBOARD_ALARM_COUNT_CHANGE_EVENT))
      source.addEventListener(DASHBOARD_MODULE_DATA_EVENT, handleTypedEvent(DASHBOARD_MODULE_DATA_EVENT))
      source.addEventListener("message", handleMessage as EventListener)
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

  private dispatchEvent(event: DashboardStreamEvent): void {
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

  private setStatus(status: DashboardStreamStatus): void {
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
      // 不再永久放弃：进入 failed 状态后以最大间隔继续低频重连，避免仪表盘永久失去实时推送
      this.setStatus("failed")
      this.clearReconnectTimer()
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null
        this.reconnectAttempts = 0
        void this.openOnce()
      }, this.options.reconnectMaxDelayMs)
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

export const createDashboardStreamClient = (options: DashboardStreamClientOptions = {}) => (
  new DashboardStreamClient(options)
)

export const __testing__ = {
  appendQuery,
  safeParseEvent,
  toAbsoluteUrl,
}
