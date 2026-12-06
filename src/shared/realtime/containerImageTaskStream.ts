import { createWsTicketApi } from "@/shared/api/auth"
import { SseEventDeduplicator } from "@/shared/realtime/sseEventDedupe"

export const CONTAINER_IMAGE_TASK_STREAM_PATH = "/api/container-images/streams/tasks/sse"
export const CONTAINER_IMAGE_TASK_STREAM_EVENT = "container_image.task.changed"
export const CONTAINER_IMAGE_TASK_STREAM_PURPOSE = "container_image_tasks"

export interface ContainerImageTaskStreamTicket {
  url: string
  expires_at: number
}

export interface ContainerImageTaskChangedEvent {
  task_type: string
  task_id: string
  status?: string
  progress?: Record<string, unknown>
  image_id?: string
  error_message?: string
  [key: string]: unknown
}

export type ContainerImageTaskStreamHandler = (event: ContainerImageTaskChangedEvent) => void
export type ContainerImageTaskStreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "closed" | "failed"
export type ContainerImageTaskStreamStatusHandler = (status: ContainerImageTaskStreamStatus) => void

export interface ContainerImageTaskStreamClientOptions {
  fetchTicket?: () => Promise<ContainerImageTaskStreamTicket>
  onError?: (error: Error) => void
  onStatus?: ContainerImageTaskStreamStatusHandler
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

const safeParseEvent = (raw: string): ContainerImageTaskChangedEvent | null => {
  try {
    const parsed = JSON.parse(raw)
    if (
      parsed
      && typeof parsed === "object"
      && typeof parsed.task_type === "string"
      && typeof parsed.task_id === "string"
    ) {
      return parsed as ContainerImageTaskChangedEvent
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

export const fetchContainerImageTaskStreamTicket = async (): Promise<ContainerImageTaskStreamTicket> => {
  const res = await createWsTicketApi({
    purpose: CONTAINER_IMAGE_TASK_STREAM_PURPOSE,
    path: CONTAINER_IMAGE_TASK_STREAM_PATH,
  })
  const ticket = res?.data?.ticket
  const expires = Number(res?.data?.expires ?? 0)
  if (!ticket) {
    throw new Error("Container image task stream ticket missing")
  }
  return {
    url: appendQuery(CONTAINER_IMAGE_TASK_STREAM_PATH, "ws_ticket", ticket),
    expires_at: Number.isFinite(expires) && expires > 0 ? expires : Math.floor(Date.now() / 1000) + 30,
  }
}

export class ContainerImageTaskStreamClient {
  private status: ContainerImageTaskStreamStatus = "idle"
  private sse: EventSource | null = null
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private explicitlyClosed = false
  private readonly eventDeduplicator = new SseEventDeduplicator()
  private readonly handlers = new Set<ContainerImageTaskStreamHandler>()
  private readonly options: {
    fetchTicket: () => Promise<ContainerImageTaskStreamTicket>
    onError?: (error: Error) => void
    onStatus?: ContainerImageTaskStreamStatusHandler
    maxReconnectAttempts: number
    reconnectBaseDelayMs: number
    reconnectMaxDelayMs: number
  }

  constructor(options: ContainerImageTaskStreamClientOptions = {}) {
    this.options = {
      fetchTicket: options.fetchTicket ?? fetchContainerImageTaskStreamTicket,
      onError: options.onError,
      onStatus: options.onStatus,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULTS.maxReconnectAttempts,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULTS.reconnectBaseDelayMs,
      reconnectMaxDelayMs: options.reconnectMaxDelayMs ?? DEFAULTS.reconnectMaxDelayMs,
    }
  }

  get currentStatus(): ContainerImageTaskStreamStatus {
    return this.status
  }

  onEvent(handler: ContainerImageTaskStreamHandler): void {
    this.handlers.add(handler)
  }

  offEvent(handler: ContainerImageTaskStreamHandler): void {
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
    let ticket: ContainerImageTaskStreamTicket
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
      source.addEventListener(CONTAINER_IMAGE_TASK_STREAM_EVENT, handleEvent as EventListener)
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

  private dispatchEvent(event: ContainerImageTaskChangedEvent): void {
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

  private setStatus(status: ContainerImageTaskStreamStatus): void {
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
      void this.openOnce()
    }, delay)
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer === null) return
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
  }
}

export const createContainerImageTaskStreamClient = (options: ContainerImageTaskStreamClientOptions = {}) => (
  new ContainerImageTaskStreamClient(options)
)

export const __testing__ = {
  appendQuery,
  safeParseEvent,
  toAbsoluteUrl,
}
