import { tokenStorage } from "@/shared/auth/tokenStorage"

export const CLUSTER_EXECUTION_STREAM_PATH = "/api/execute"
export const CLUSTER_EXECUTION_STREAM_EVENT = "execution.progress"
export const CLUSTER_EXECUTION_STREAM_PURPOSE = "cluster_execution"

export interface ClusterExecutionStreamTicket {
  url: string
  expires_at: number
}

export interface ClusterExecutionProgressEvent {
  type: "progress"
  task_id: string
  phase?: string
  total_nodes?: number
  succeeded?: number
  failed?: number
  skipped?: number
  completed_at?: string | null
  abort_reason?: string
}

export interface ClusterExecutionStdoutEvent {
  type: "stdout"
  task_id: string
  result_uuid: string
  line: string
}

export interface ClusterExecutionNodeResultEvent {
  type: "node_result"
  task_id: string
  result_uuid: string
  node_name: string
  success: boolean
  status_code?: number | null
}

export type ClusterExecutionStreamEvent =
  | ClusterExecutionProgressEvent
  | ClusterExecutionStdoutEvent
  | ClusterExecutionNodeResultEvent

export type ClusterExecutionStreamHandler = (event: ClusterExecutionStreamEvent) => void
export type ClusterExecutionStreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "closed" | "failed"
export type ClusterExecutionStreamStatusHandler = (status: ClusterExecutionStreamStatus) => void

export interface ClusterExecutionStreamClientOptions {
  taskId: string
  fetchTicket?: () => Promise<ClusterExecutionStreamTicket>
  onError?: (error: Error) => void
  onStatus?: ClusterExecutionStreamStatusHandler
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

const toAbsoluteUrl = (url: string): string => {
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url
  }
  if (typeof window !== "undefined" && window.location) {
    return new URL(url, window.location.origin).toString()
  }
  return url
}

const safeParseEvent = (raw: string): ClusterExecutionStreamEvent | null => {
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === "object" && typeof parsed.task_id === "string" && typeof parsed.type === "string") {
      return parsed as ClusterExecutionStreamEvent
    }
  } catch {
    // ignore malformed frames
  }
  return null
}

export const fetchClusterExecutionStreamTicket = async (taskId: string): Promise<ClusterExecutionStreamTicket> => {
  // Backend provides a direct SSE endpoint at /<taskId>/stream with Bearer token auth.
  // No ticket exchange is needed — use the JWT token directly.
  const path = `${CLUSTER_EXECUTION_STREAM_PATH}/${taskId}/stream`
  return {
    url: path,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  }
}

export class ClusterExecutionStreamClient {
  private status: ClusterExecutionStreamStatus = "idle"
  private abortController: AbortController | null = null
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private explicitlyClosed = false
  private readonly handlers = new Set<ClusterExecutionStreamHandler>()
  private readonly options: {
    taskId: string
    fetchTicket: () => Promise<ClusterExecutionStreamTicket>
    onError?: (error: Error) => void
    onStatus?: ClusterExecutionStreamStatusHandler
    maxReconnectAttempts: number
    reconnectBaseDelayMs: number
    reconnectMaxDelayMs: number
  }

  constructor(options: ClusterExecutionStreamClientOptions) {
    this.options = {
      taskId: options.taskId,
      fetchTicket: options.fetchTicket ?? (() => fetchClusterExecutionStreamTicket(options.taskId)),
      onError: options.onError,
      onStatus: options.onStatus,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULTS.maxReconnectAttempts,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULTS.reconnectBaseDelayMs,
      reconnectMaxDelayMs: options.reconnectMaxDelayMs ?? DEFAULTS.reconnectMaxDelayMs,
    }
  }

  get currentStatus(): ClusterExecutionStreamStatus {
    return this.status
  }

  onEvent(handler: ClusterExecutionStreamHandler): void {
    this.handlers.add(handler)
  }

  offEvent(handler: ClusterExecutionStreamHandler): void {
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
    let ticket: ClusterExecutionStreamTicket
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
      // 用 fetch 而非 EventSource，因为后者无法携带 Authorization 头
      const token = tokenStorage.getAccess()
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {}
      const controller = new AbortController()
      this.abortController = controller

      const response = await fetch(url, { headers, signal: controller.signal })
      if (!response.ok) {
        throw new Error(`SSE request failed with status ${response.status}`)
      }
      this.reconnectAttempts = 0
      this.setStatus("open")

      // Read SSE stream and dispatch events
      void this.readSSEStream(response, controller)
    } catch (err) {
      if (this.explicitlyClosed) return
      this.emitError(err instanceof Error ? err : new Error(String(err)))
      this.scheduleReconnect()
    }
  }

  private async readSSEStream(response: Response, controller: AbortController): Promise<void> {
    try {
      const reader = response.body?.getReader()
      if (!reader) {
        throw new Error("Response body is not readable")
      }
      const decoder = new TextDecoder()
      let buffer = ""
      while (true) {
        const { done, value } = await reader.read()
        if (done || this.explicitlyClosed) break
        buffer += decoder.decode(value, { stream: true })
        // Process complete SSE events (separated by double newline)
        const parts = buffer.split("\n\n")
        buffer = parts.pop() ?? ""
        for (const part of parts) {
          if (!part.trim()) continue
          const eventData = this.parseSSEFrame(part)
          if (eventData) {
            this.dispatchEvent(eventData)
          }
        }
      }
    } catch (err) {
      if (this.explicitlyClosed) return
      this.emitError(err instanceof Error ? err : new Error(String(err)))
    } finally {
      controller.abort()
      if (!this.explicitlyClosed) {
        this.scheduleReconnect()
      }
    }
  }

  private parseSSEFrame(raw: string): ClusterExecutionStreamEvent | null {
    let data = ""
    for (const line of raw.split("\n")) {
      if (line.startsWith("data:")) {
        const value = line.slice(5)
        data += value.startsWith(" ") ? value.slice(1) : value
      }
    }
    if (!data) return null
    return safeParseEvent(data)
  }

  private dispatchEvent(event: ClusterExecutionStreamEvent): void {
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

  private setStatus(status: ClusterExecutionStreamStatus): void {
    if (this.status === status) return
    this.status = status
    this.options.onStatus?.(status)
  }

  private teardownTransport(): void {
    if (this.abortController) {
      try {
        this.abortController.abort()
      } catch {
        // ignore
      }
      this.abortController = null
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

export const createClusterExecutionStreamClient = (options: ClusterExecutionStreamClientOptions) => (
  new ClusterExecutionStreamClient(options)
)

export const __testing__ = {
  appendQuery,
  safeParseEvent,
  toAbsoluteUrl,
}
