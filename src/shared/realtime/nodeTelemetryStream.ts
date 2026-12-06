import { createWsTicketApi } from "@/shared/api/auth"

/** 节点遥测 SSE 端点路径模板 */
export const NODE_TELEMETRY_STREAM_PATH_PREFIX = "/api/nodes/"
export const NODE_TELEMETRY_STREAM_PATH_SUFFIX = "/telemetry/sse"
export const NODE_TELEMETRY_STREAM_EVENT = "node.telemetry.update"
export const NODE_TELEMETRY_STREAM_PURPOSE = "node_telemetry_stream"

export interface NodeTelemetryStreamTicket {
  url: string
  expires_at: number
}

/** 节点遥测数据（与后端 usage_data 结构一致） */
export interface NodeTelemetryUpdateEvent {
  node_uuid: string
  usage: {
    timestamp?: string
    cpu_usage?: number
    cpu_core?: Record<string, number>
    memory?: number
    memory_used?: number
    swap?: number
    disk_io?: { read: number; write: number }
    disk_space?: Array<{
      mount_point?: string
      total?: number
      used?: number
      fs_type?: string
    }>
    network_io?: Record<string, unknown>
    loadavg?: {
      one_minute: number
      five_minute: number
      fifteen_minute: number
    }
    accelerators?: Array<{
      name?: string
      usage?: number
      memory?: { usage?: number; total?: number; used?: number }
    }>
    [key: string]: unknown
  }
}

export type NodeTelemetryStreamHandler = (event: NodeTelemetryUpdateEvent) => void
export type NodeTelemetryStreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "closed" | "failed"
export type NodeTelemetryStreamStatusHandler = (status: NodeTelemetryStreamStatus) => void

export interface NodeTelemetryStreamClientOptions {
  nodeUuid: string
  fetchTicket?: (nodeUuid: string) => Promise<NodeTelemetryStreamTicket>
  onError?: (error: Error) => void
  onStatus?: NodeTelemetryStreamStatusHandler
  maxReconnectAttempts?: number
  reconnectBaseDelayMs?: number
  reconnectMaxDelayMs?: number
}

const DEFAULTS = {
  maxReconnectAttempts: 10,
  reconnectBaseDelayMs: 1000,
  reconnectMaxDelayMs: 30000,
}

const appendQuery = (url: string, key: string, value: string): string => {
  const separator = url.includes("?") ? "&" : "?"
  return `${url}${separator}${key}=${encodeURIComponent(value)}`
}

const safeParseEvent = (raw: string): NodeTelemetryUpdateEvent | null => {
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === "object" && typeof parsed.node_uuid === "string" && parsed.usage) {
      return parsed as NodeTelemetryUpdateEvent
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

export const buildTelemetryStreamPath = (nodeUuid: string): string => (
  `${NODE_TELEMETRY_STREAM_PATH_PREFIX}${encodeURIComponent(nodeUuid)}${NODE_TELEMETRY_STREAM_PATH_SUFFIX}`
)

export const fetchNodeTelemetryStreamTicket = async (nodeUuid: string): Promise<NodeTelemetryStreamTicket> => {
  const path = buildTelemetryStreamPath(nodeUuid)
  const res = await createWsTicketApi({
    purpose: NODE_TELEMETRY_STREAM_PURPOSE,
    path,
  })
  const ticket = res?.data?.ticket
  const expires = Number(res?.data?.expires ?? 0)
  if (!ticket) {
    throw new Error("Node telemetry stream ticket missing")
  }
  return {
    url: appendQuery(path, "ws_ticket", ticket),
    expires_at: Number.isFinite(expires) && expires > 0 ? expires : Math.floor(Date.now() / 1000) + 30,
  }
}

/**
 * 节点遥测 SSE 客户端
 *
 * 通过 EventSource 订阅 /api/nodes/<uuid>/telemetry/sse，
 * 接收实时遥测数据（CPU/内存/磁盘/网络/负载等）。
 * 支持自动重连（指数退避）和按需订阅。
 */
export class NodeTelemetryStreamClient {
  private status: NodeTelemetryStreamStatus = "idle"
  private sse: EventSource | null = null
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private explicitlyClosed = false
  private readonly handlers = new Set<NodeTelemetryStreamHandler>()
  private readonly nodeUuid: string
  private readonly options: {
    fetchTicket: (nodeUuid: string) => Promise<NodeTelemetryStreamTicket>
    onError?: (error: Error) => void
    onStatus?: NodeTelemetryStreamStatusHandler
    maxReconnectAttempts: number
    reconnectBaseDelayMs: number
    reconnectMaxDelayMs: number
  }

  constructor(options: NodeTelemetryStreamClientOptions) {
    this.nodeUuid = options.nodeUuid
    this.options = {
      fetchTicket: options.fetchTicket ?? fetchNodeTelemetryStreamTicket,
      onError: options.onError,
      onStatus: options.onStatus,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULTS.maxReconnectAttempts,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULTS.reconnectBaseDelayMs,
      reconnectMaxDelayMs: options.reconnectMaxDelayMs ?? DEFAULTS.reconnectMaxDelayMs,
    }
  }

  get currentStatus(): NodeTelemetryStreamStatus {
    return this.status
  }

  onEvent(handler: NodeTelemetryStreamHandler): void {
    this.handlers.add(handler)
  }

  offEvent(handler: NodeTelemetryStreamHandler): void {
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
    let ticket: NodeTelemetryStreamTicket
    try {
      ticket = await this.options.fetchTicket(this.nodeUuid)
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
      source.addEventListener(NODE_TELEMETRY_STREAM_EVENT, handleEvent as EventListener)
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

  private dispatchEvent(event: NodeTelemetryUpdateEvent): void {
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

  private setStatus(status: NodeTelemetryStreamStatus): void {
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

export const createNodeTelemetryStreamClient = (options: NodeTelemetryStreamClientOptions) => (
  new NodeTelemetryStreamClient(options)
)

export const __testing__ = {
  appendQuery,
  safeParseEvent,
  toAbsoluteUrl,
  buildTelemetryStreamPath,
}
