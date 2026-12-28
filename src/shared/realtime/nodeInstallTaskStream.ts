import { createWsTicketApi } from "@/shared/api/auth"

export const NODE_INSTALL_TASK_STREAM_PATH = "/api/nodes/installs/streams/tasks/sse"
export const NODE_INSTALL_TASK_STREAM_EVENT = "node_install.task.changed"
export const NODE_INSTALL_TASK_STREAM_PURPOSE = "node_install_tasks"

export interface NodeInstallTaskStreamTicket {
  url: string
  expires_at: number
}

export interface NodeInstallTaskChangedEvent {
  task_id: string
  node_uuid?: string
  node_name?: string
  action?: number
  status?: number
  allow_unknown_host?: boolean
  use_saved_credential?: boolean
  target_host?: string
  target_arch?: string
  target_os?: string
  error_message?: string
  worker_task_id?: string
  started_at?: string | null
  finished_at?: string | null
  created_at?: string | null
  step?: string
  log?: Record<string, unknown> | null
  progress?: {
    current?: number
    total?: number
  } | null
  [key: string]: unknown
}

export type NodeInstallTaskStreamHandler = (event: NodeInstallTaskChangedEvent) => void
export type NodeInstallTaskStreamStatus = "idle" | "connecting" | "open" | "reconnecting" | "closed" | "failed"
export type NodeInstallTaskStreamStatusHandler = (status: NodeInstallTaskStreamStatus) => void

export interface NodeInstallTaskStreamClientOptions {
  nodeUuid?: string
  batchId?: string
  fetchTicket?: () => Promise<NodeInstallTaskStreamTicket>
  onError?: (error: Error) => void
  onStatus?: NodeInstallTaskStreamStatusHandler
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

const safeParseEvent = (raw: string): NodeInstallTaskChangedEvent | null => {
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === "object" && typeof parsed.task_id === "string") {
      return parsed as NodeInstallTaskChangedEvent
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

/** 取票是否被权限拒绝：服务端对没有节点编辑权限的用户返回 403。 */
const isPermissionDenied = (error: unknown): boolean => {
  if (!error || typeof error !== "object" || !("response" in error)) return false
  return (error as { response?: { status?: number } }).response?.status === 403
}

export const fetchNodeInstallTaskStreamTicket = async (): Promise<NodeInstallTaskStreamTicket> => {
  const res = await createWsTicketApi({
    purpose: NODE_INSTALL_TASK_STREAM_PURPOSE,
    path: NODE_INSTALL_TASK_STREAM_PATH,
  })
  const ticket = res?.data?.ticket
  const expires = Number(res?.data?.expires ?? 0)
  if (!ticket) {
    throw new Error("Node install task stream ticket missing")
  }
  return {
    url: appendQuery(NODE_INSTALL_TASK_STREAM_PATH, "ws_ticket", ticket),
    expires_at: Number.isFinite(expires) && expires > 0 ? expires : Math.floor(Date.now() / 1000) + 30,
  }
}

export class NodeInstallTaskStreamClient {
  private status: NodeInstallTaskStreamStatus = "idle"
  private sse: EventSource | null = null
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private explicitlyClosed = false
  private readonly handlers = new Set<NodeInstallTaskStreamHandler>()
  private readonly options: {
    nodeUuid?: string
    batchId?: string
    fetchTicket: () => Promise<NodeInstallTaskStreamTicket>
    onError?: (error: Error) => void
    onStatus?: NodeInstallTaskStreamStatusHandler
    maxReconnectAttempts: number
    reconnectBaseDelayMs: number
    reconnectMaxDelayMs: number
  }

  constructor(options: NodeInstallTaskStreamClientOptions = {}) {
    this.options = {
      nodeUuid: options.nodeUuid,
      batchId: options.batchId,
      fetchTicket: options.fetchTicket ?? fetchNodeInstallTaskStreamTicket,
      onError: options.onError,
      onStatus: options.onStatus,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULTS.maxReconnectAttempts,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULTS.reconnectBaseDelayMs,
      reconnectMaxDelayMs: options.reconnectMaxDelayMs ?? DEFAULTS.reconnectMaxDelayMs,
    }
  }

  get currentStatus(): NodeInstallTaskStreamStatus {
    return this.status
  }

  onEvent(handler: NodeInstallTaskStreamHandler): void {
    this.handlers.add(handler)
  }

  offEvent(handler: NodeInstallTaskStreamHandler): void {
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
    let ticket: NodeInstallTaskStreamTicket
    try {
      ticket = await this.options.fetchTicket()
    } catch (err) {
      this.emitError(err instanceof Error ? err : new Error(String(err)))
      if (isPermissionDenied(err)) {
        // 权限被拒不会因重试而改变：直接进入失败态，不再退避重连。
        this.reconnectAttempts = this.options.maxReconnectAttempts
        this.setStatus("failed")
        return
      }
      this.scheduleReconnect()
      return
    }
    if (this.explicitlyClosed) return
    if (!ticket || typeof ticket.url !== "string" || !ticket.url) {
      this.emitError(new Error("fetchTicket returned invalid ticket"))
      this.scheduleReconnect()
      return
    }

    let url = toAbsoluteUrl(ticket.url)
    if (this.options.batchId) {
      const scoped = new URL(url)
      scoped.searchParams.set('batch_id', this.options.batchId)
      url = scoped.toString()
    } else if (this.options.nodeUuid) {
      const scoped = new URL(url)
      scoped.searchParams.set('node_uuid', this.options.nodeUuid)
      url = scoped.toString()
    }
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
      source.addEventListener(NODE_INSTALL_TASK_STREAM_EVENT, handleEvent as EventListener)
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

  private dispatchEvent(event: NodeInstallTaskChangedEvent): void {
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

  private setStatus(status: NodeInstallTaskStreamStatus): void {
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

export const createNodeInstallTaskStreamClient = (options: NodeInstallTaskStreamClientOptions = {}) => (
  new NodeInstallTaskStreamClient(options)
)

export const __testing__ = {
  appendQuery,
  safeParseEvent,
  toAbsoluteUrl,
}
