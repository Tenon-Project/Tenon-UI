import { SseEventDeduplicator } from "@/shared/realtime/sseEventDedupe"

export const INSTALL_PROGRESS_STREAM_PATH = "/api/install/stream/sse"
export const INSTALL_PROGRESS_EVENT = "install.progress.changed"

export interface InstallProgressStepState {
  step: string
  status: string
  data?: Record<string, unknown>
  updated_at?: string
}

export interface InstallProgressEvent {
  type: typeof INSTALL_PROGRESS_EVENT
  session_key?: string
  step?: string
  status?: string
  steps?: InstallProgressStepState[]
  _sse_event_id?: string
  [key: string]: unknown
}

export type InstallProgressStreamHandler = (event: InstallProgressEvent) => void
export type InstallProgressStreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "closed" | "failed"
export type InstallProgressStreamStatusHandler = (status: InstallProgressStreamStatus) => void

export interface InstallProgressStreamClientOptions {
  url?: string
  onError?: (error: Error) => void
  onStatus?: InstallProgressStreamStatusHandler
  maxReconnectAttempts?: number
  reconnectBaseDelayMs?: number
  reconnectMaxDelayMs?: number
}

const DEFAULTS = {
  maxReconnectAttempts: 5,
  reconnectBaseDelayMs: 1000,
  reconnectMaxDelayMs: 10000,
}

const isKnownEventType = (type: string): type is InstallProgressEvent["type"] => (
  type === INSTALL_PROGRESS_EVENT
)

const parseJsonPayload = (raw: string): unknown => {
  const parsed = JSON.parse(raw)
  if (typeof parsed === "string") {
    return JSON.parse(parsed)
  }
  return parsed
}

const safeParseEvent = (raw: string): InstallProgressEvent | null => {
  try {
    const parsed = parseJsonPayload(raw)
    if (!parsed || typeof parsed !== "object") {
      return null
    }
    const payload = parsed as Record<string, unknown>
    const eventType = typeof payload.type === "string" && isKnownEventType(payload.type)
      ? payload.type
      : INSTALL_PROGRESS_EVENT
    return {
      ...payload,
      type: eventType,
    } as InstallProgressEvent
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

/**
 * 安装进度 SSE 客户端。
 *
 * 安装阶段端点为匿名可达（AuthMiddleware 公开路径），因此直连
 * ``/api/install/stream/sse``，无需 ws_ticket；断开后按指数退避重连。
 */
export class InstallProgressStreamClient {
  private status: InstallProgressStreamStatus = "idle"
  private sse: EventSource | null = null
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private explicitlyClosed = false
  private readonly eventDeduplicator = new SseEventDeduplicator()
  private readonly handlers = new Set<InstallProgressStreamHandler>()
  private readonly options: {
    url: string
    onError?: (error: Error) => void
    onStatus?: InstallProgressStreamStatusHandler
    maxReconnectAttempts: number
    reconnectBaseDelayMs: number
    reconnectMaxDelayMs: number
  }

  constructor(options: InstallProgressStreamClientOptions = {}) {
    this.options = {
      url: options.url ?? INSTALL_PROGRESS_STREAM_PATH,
      onError: options.onError,
      onStatus: options.onStatus,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULTS.maxReconnectAttempts,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULTS.reconnectBaseDelayMs,
      reconnectMaxDelayMs: options.reconnectMaxDelayMs ?? DEFAULTS.reconnectMaxDelayMs,
    }
  }

  get currentStatus(): InstallProgressStreamStatus {
    return this.status
  }

  onEvent(handler: InstallProgressStreamHandler): void {
    this.handlers.add(handler)
  }

  offEvent(handler: InstallProgressStreamHandler): void {
    this.handlers.delete(handler)
  }

  connect(): void {
    this.explicitlyClosed = false
    this.reconnectAttempts = 0
    this.openOnce()
  }

  close(): void {
    this.explicitlyClosed = true
    this.clearReconnectTimer()
    this.teardownTransport()
    this.setStatus("closed")
  }

  private openOnce(): void {
    this.setStatus(this.reconnectAttempts === 0 ? "connecting" : "reconnecting")
    this.teardownTransport()
    try {
      const source = new EventSource(toAbsoluteUrl(this.options.url))
      this.sse = source
      const handleTypedEvent = (event: Event) => {
        const parsed = safeParseEvent(String((event as MessageEvent<string>).data ?? ""))
        if (parsed) {
          this.dispatchEvent(parsed)
        }
      }
      source.addEventListener(INSTALL_PROGRESS_EVENT, handleTypedEvent)
      source.addEventListener("message", handleTypedEvent as EventListener)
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

  private dispatchEvent(event: InstallProgressEvent): void {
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

  private setStatus(status: InstallProgressStreamStatus): void {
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
      this.setStatus("failed")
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
      this.openOnce()
    }, delay)
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer === null) return
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
  }
}

export const createInstallProgressStreamClient = (options: InstallProgressStreamClientOptions = {}) => (
  new InstallProgressStreamClient(options)
)

export const __testing__ = {
  safeParseEvent,
  toAbsoluteUrl,
}
