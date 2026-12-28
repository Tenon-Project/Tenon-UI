/**
 * PluginStreamClient — 浏览器订阅插件实时流（P0-7）。
 *
 * 用法约定：
 * - 插件后端通过 ``host_issue_stream_subscription_ticket`` 生成路径绑定的一次性
 *   订阅 URL，再通过它自己的 REST API 把 ``{url, expires_at}`` 返回给前端。
 * - ``PluginStreamClient`` 接受一个 ``fetchTicket()`` 回调，每次连接 / 重连都重新
 *   拉取票据，保证票据始终是一次性的。
 * - WS transport：URL 以 ``ws_ticket`` 查询参数携带票据，``new WebSocket(url)``。
 * - SSE transport：URL 以 ``ws_ticket`` 查询参数携带票据，``new EventSource(url)``。
 * - 自动重连：最大 5 次，指数退避（基准 1s，最大 30s）。
 * - 背压：内部 buffer 容量 ``maxBufferedEvents``（默认 1000），超过即丢弃最旧。
 *
 * 不做任何业务解码——事件原始 JSON 透传给 ``onEvent`` 回调。
 */

export interface StreamEvent {
  stream_id: string
  seq: number
  event_type: string
  ts: number
  data: Record<string, unknown>
}

export interface StreamTicket {
  url: string
  expires_at: number
}

export type StreamEventHandler = (event: StreamEvent) => void
export type StreamErrorHandler = (error: Error) => void
export type StreamStatusHandler = (status: PluginStreamClientStatus) => void

export type PluginStreamClientStatus =
  | "idle"
  | "connecting"
  | "open"
  | "reconnecting"
  | "closed"
  | "failed"

export interface PluginStreamClientOptions {
  /** 票据拉取函数；每次连接都会调用以获得一次性 URL。 */
  fetchTicket: () => Promise<StreamTicket>
  /** 传输协议；不传则根据 URL 自动嗅探（``/sse`` 结尾 → ``sse``）。 */
  transport?: "ws" | "sse"
  /** 最大重连次数；默认 5。 */
  maxReconnectAttempts?: number
  /** 重连基准延迟 (ms)；默认 1000。 */
  reconnectBaseDelayMs?: number
  /** 重连最大延迟 (ms)；默认 30000。 */
  reconnectMaxDelayMs?: number
  /** 事件缓冲上限；超过即按 FIFO 丢弃最旧；默认 1000。 */
  maxBufferedEvents?: number
  /** 调试/状态变化回调（可选）。 */
  onStatus?: StreamStatusHandler
}

const DEFAULTS = {
  maxReconnectAttempts: 5,
  reconnectBaseDelayMs: 1000,
  reconnectMaxDelayMs: 30000,
  maxBufferedEvents: 1000,
}

const TERMINAL_EVENT_TYPE = "stream.closed"

const detectTransport = (url: string): "ws" | "sse" => {
  const pathOnly = url.split("?")[0] || ""
  return pathOnly.endsWith("/sse") || pathOnly.endsWith("/sse/") ? "sse" : "ws"
}

const safeParseEvent = (raw: string): StreamEvent | null => {
  try {
    const parsed = JSON.parse(raw)
    if (
      parsed
      && typeof parsed === "object"
      && typeof parsed.event_type === "string"
      && typeof parsed.stream_id === "string"
      && typeof parsed.seq === "number"
    ) {
      return parsed as StreamEvent
    }
  } catch {
    // fall through
  }
  return null
}

export class PluginStreamClient {
  private status: PluginStreamClientStatus = "idle"
  private ws: WebSocket | null = null
  private sse: EventSource | null = null
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private explicitlyClosed = false
  private generation = 0
  private readonly handlers = new Set<StreamEventHandler>()
  private readonly errorHandlers = new Set<StreamErrorHandler>()
  private readonly buffer: StreamEvent[] = []
  private readonly options: Required<
    Omit<PluginStreamClientOptions, "transport" | "onStatus">
  > & Pick<PluginStreamClientOptions, "transport" | "onStatus">

  constructor(
    public readonly pluginId: string,
    public readonly streamId: string,
    options: PluginStreamClientOptions,
  ) {
    if (!pluginId) throw new Error("pluginId required")
    if (!streamId) throw new Error("streamId required")
    if (!options || typeof options.fetchTicket !== "function") {
      throw new Error("fetchTicket is required")
    }
    this.options = {
      fetchTicket: options.fetchTicket,
      transport: options.transport,
      onStatus: options.onStatus,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULTS.maxReconnectAttempts,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULTS.reconnectBaseDelayMs,
      reconnectMaxDelayMs: options.reconnectMaxDelayMs ?? DEFAULTS.reconnectMaxDelayMs,
      maxBufferedEvents: options.maxBufferedEvents ?? DEFAULTS.maxBufferedEvents,
    }
  }

  get currentStatus(): PluginStreamClientStatus {
    return this.status
  }

  onEvent(handler: StreamEventHandler): void {
    const wasEmpty = this.handlers.size === 0
    this.handlers.add(handler)
    if (wasEmpty && this.buffer.length > 0) {
      this.flushBuffered()
    }
  }

  offEvent(handler: StreamEventHandler): void {
    this.handlers.delete(handler)
  }

  onError(handler: StreamErrorHandler): void {
    this.errorHandlers.add(handler)
  }

  offError(handler: StreamErrorHandler): void {
    this.errorHandlers.delete(handler)
  }

  async connect(): Promise<void> {
    this.generation += 1
    this.clearReconnectTimer()
    this.teardownTransport()
    this.explicitlyClosed = false
    this.reconnectAttempts = 0
    await this.openOnce()
  }

  close(): void {
    this.generation += 1
    this.explicitlyClosed = true
    this.clearReconnectTimer()
    this.teardownTransport()
    this.setStatus("closed")
  }

  private toAbsoluteUrl(url: string): string {
    if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("ws://") || url.startsWith("wss://")) {
      return url
    }
    if (typeof window !== "undefined" && window.location) {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
      const host = window.location.host
      const transport = this.options.transport ?? detectTransport(url)
      if (transport === "ws") {
        return `${protocol}//${host}${url}`
      }
      return `${window.location.protocol}//${host}${url}`
    }
    return url
  }

  private async openOnce(): Promise<void> {
    const generation = this.generation
    if (this.explicitlyClosed) return
    this.setStatus(this.reconnectAttempts === 0 ? "connecting" : "reconnecting")
    let ticket: StreamTicket
    try {
      ticket = await this.options.fetchTicket()
    } catch (err) {
      if (this.explicitlyClosed || generation !== this.generation) return
      const error = err instanceof Error ? err : new Error(String(err))
      this.emitError(error)
      this.scheduleReconnect()
      return
    }
    if (this.explicitlyClosed || generation !== this.generation) return
    if (!ticket || typeof ticket.url !== "string" || !ticket.url) {
      this.emitError(new Error("fetchTicket returned invalid ticket"))
      this.scheduleReconnect()
      return
    }

    const transport = this.options.transport ?? detectTransport(ticket.url)
    const url = this.toAbsoluteUrl(ticket.url)
    this.teardownTransport()
    if (transport === "ws") {
      this.openWebSocket(url)
    } else {
      this.openEventSource(url)
    }
  }

  private openWebSocket(url: string): void {
    try {
      const ws = new WebSocket(url)
      this.ws = ws
      ws.addEventListener("open", () => {
        if (this.ws !== ws || this.explicitlyClosed) return
        this.reconnectAttempts = 0
        this.setStatus("open")
      })
      ws.addEventListener("message", (event: MessageEvent<string>) => {
        if (this.ws !== ws || this.explicitlyClosed) return
        const parsed = safeParseEvent(String(event.data ?? ""))
        if (parsed) this.dispatchEvent(parsed)
      })
      ws.addEventListener("close", () => {
        if (this.ws !== ws || this.explicitlyClosed) return
        this.scheduleReconnect()
      })
      ws.addEventListener("error", () => {
        if (this.ws !== ws || this.explicitlyClosed) return
        this.emitError(new Error("WebSocket transport error"))
      })
    } catch (err) {
      this.emitError(err instanceof Error ? err : new Error(String(err)))
      this.scheduleReconnect()
    }
  }

  private openEventSource(url: string): void {
    try {
      const source = new EventSource(url)
      this.sse = source
      source.addEventListener("open", () => {
        if (this.sse !== source || this.explicitlyClosed) return
        this.reconnectAttempts = 0
        this.setStatus("open")
      })
      source.addEventListener("message", (event: MessageEvent<string>) => {
        if (this.sse !== source || this.explicitlyClosed) return
        const parsed = safeParseEvent(String(event.data ?? ""))
        if (parsed) this.dispatchEvent(parsed)
      })
      source.addEventListener("error", () => {
        if (this.sse !== source || this.explicitlyClosed) return
        this.emitError(new Error("EventSource transport error"))
        this.sse = null
        source.close()
        this.scheduleReconnect()
      })
    } catch (err) {
      this.emitError(err instanceof Error ? err : new Error(String(err)))
      this.scheduleReconnect()
    }
  }

  private dispatchEvent(event: StreamEvent): void {
    if (this.handlers.size === 0) {
      this.buffer.push(event)
      while (this.buffer.length > this.options.maxBufferedEvents) {
        this.buffer.shift()
      }
    } else {
      for (const handler of this.handlers) {
        try {
          handler(event)
        } catch (err) {
          this.emitError(err instanceof Error ? err : new Error(String(err)))
        }
      }
    }
    if (event.event_type === TERMINAL_EVENT_TYPE) {
      this.explicitlyClosed = true
      this.teardownTransport()
      this.setStatus("closed")
    }
  }

  private flushBuffered(): void {
    if (this.handlers.size === 0) return
    while (this.buffer.length > 0) {
      const event = this.buffer.shift() as StreamEvent
      for (const handler of this.handlers) {
        try {
          handler(event)
        } catch (err) {
          this.emitError(err instanceof Error ? err : new Error(String(err)))
        }
      }
    }
  }

  private emitError(error: Error): void {
    for (const handler of this.errorHandlers) {
      try {
        handler(error)
      } catch {
        // swallow handler errors – they should not break the client
      }
    }
  }

  private setStatus(status: PluginStreamClientStatus): void {
    if (this.status === status) return
    this.status = status
    if (status === "open") this.flushBuffered()
    this.options.onStatus?.(status)
  }

  private teardownTransport(): void {
    if (this.ws) {
      const ws = this.ws
      this.ws = null
      try {
        ws.close()
      } catch {
        // ignore
      }
    }
    if (this.sse) {
      const sse = this.sse
      this.sse = null
      try {
        sse.close()
      } catch {
        // ignore
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.explicitlyClosed) return
    this.clearReconnectTimer()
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
    }, Math.ceil(delay * (0.75 + Math.random() * 0.25)))
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }
}

export const __testing__ = { detectTransport, safeParseEvent, TERMINAL_EVENT_TYPE }
