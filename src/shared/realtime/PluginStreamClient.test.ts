import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  PluginStreamClient,
  __testing__,
  type StreamEvent,
  type StreamTicket,
} from "@/shared/realtime/PluginStreamClient"

class FakeWebSocket extends EventTarget {
  static instances: FakeWebSocket[] = []
  static OPEN = 1
  static CLOSED = 3

  readyState = 0
  readonly sent: string[] = []
  closed = false

  constructor(readonly url: string) {
    super()
    FakeWebSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.closed = true
    this.readyState = FakeWebSocket.CLOSED
  }

  emit(type: string, init?: Record<string, unknown>) {
    if (type === "message") {
      this.dispatchEvent(new MessageEvent("message", init as MessageEventInit))
    } else {
      this.dispatchEvent(new Event(type))
    }
  }
}

class FakeEventSource extends EventTarget {
  static instances: FakeEventSource[] = []
  closed = false

  constructor(readonly url: string) {
    super()
    FakeEventSource.instances.push(this)
  }

  close() {
    this.closed = true
  }

  emit(type: string, init?: Record<string, unknown>) {
    if (type === "message") {
      this.dispatchEvent(new MessageEvent("message", init as MessageEventInit))
    } else {
      this.dispatchEvent(new Event(type))
    }
  }
}

const makeEvent = (overrides: Partial<StreamEvent> = {}): StreamEvent => ({
  stream_id: "plugin/sample-plugin/job-stdout/abc",
  seq: 0,
  event_type: "job.stdout",
  ts: 1,
  data: { line: "hello" },
  ...overrides,
})

describe("PluginStreamClient (WS)", () => {
  const originalWebSocket = globalThis.WebSocket
  const originalEventSource = globalThis.EventSource
  const originalLocation = globalThis.window?.location

  beforeEach(() => {
    vi.useFakeTimers()
    FakeWebSocket.instances = []
    FakeEventSource.instances = []
    globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket
    globalThis.EventSource = FakeEventSource as unknown as typeof EventSource
    if (typeof window !== "undefined") {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { protocol: "http:", host: "localhost" } as Location,
        writable: true,
      })
    }
  })

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket
    globalThis.EventSource = originalEventSource
    if (typeof window !== "undefined" && originalLocation) {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
        writable: true,
      })
    }
    vi.useRealTimers()
  })

  it("connect fetches ticket then opens a WebSocket to the issued URL", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>().mockResolvedValue({
      url: "/api/plugins/sample-plugin/streams/job-stdout/abc?ws_ticket=t1",
      expires_at: Math.floor(Date.now() / 1000) + 30,
    })

    const client = new PluginStreamClient(
      "sample-plugin",
      "plugin/sample-plugin/job-stdout/abc",
      { fetchTicket, transport: "ws" },
    )
    await client.connect()
    await vi.runAllTimersAsync()

    expect(fetchTicket).toHaveBeenCalledTimes(1)
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(FakeWebSocket.instances[0].url).toBe(
      "ws://localhost/api/plugins/sample-plugin/streams/job-stdout/abc?ws_ticket=t1",
    )
  })

  it("dispatches parsed events to onEvent handlers", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>().mockResolvedValue({
      url: "/api/plugins/p/streams/s?ws_ticket=t",
      expires_at: Math.floor(Date.now() / 1000) + 30,
    })
    const handler = vi.fn<(event: StreamEvent) => void>()
    const client = new PluginStreamClient("p", "plugin/p/s", { fetchTicket, transport: "ws" })
    client.onEvent(handler)
    await client.connect()
    await vi.runAllTimersAsync()

    const ws = FakeWebSocket.instances[0]
    ws.emit("open")
    ws.emit("message", { data: JSON.stringify(makeEvent({ seq: 1 })) })
    ws.emit("message", { data: JSON.stringify(makeEvent({ seq: 2 })) })

    expect(handler).toHaveBeenCalledTimes(2)
    expect(handler.mock.calls[0][0].seq).toBe(1)
    expect(handler.mock.calls[1][0].seq).toBe(2)
  })

  it("reconnects after disconnect by re-fetching the ticket (exponential backoff)", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>()
      .mockResolvedValueOnce({
        url: "/api/plugins/p/streams/s?ws_ticket=t1",
        expires_at: 1,
      })
      .mockResolvedValueOnce({
        url: "/api/plugins/p/streams/s?ws_ticket=t2",
        expires_at: 1,
      })
    const client = new PluginStreamClient("p", "plugin/p/s", {
      fetchTicket,
      transport: "ws",
      maxReconnectAttempts: 3,
      reconnectBaseDelayMs: 100,
    })
    await client.connect()
    await vi.runAllTimersAsync()

    expect(FakeWebSocket.instances).toHaveLength(1)
    FakeWebSocket.instances[0].emit("close")

    await vi.advanceTimersByTimeAsync(100)

    expect(fetchTicket).toHaveBeenCalledTimes(2)
    expect(FakeWebSocket.instances).toHaveLength(2)
    expect(FakeWebSocket.instances[1].url).toContain("ws_ticket=t2")
  })

  it("stops reconnecting after maxReconnectAttempts and reports failed", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>().mockResolvedValue({
      url: "/api/plugins/p/streams/s?ws_ticket=t",
      expires_at: 1,
    })
    const statuses: string[] = []
    const client = new PluginStreamClient("p", "plugin/p/s", {
      fetchTicket,
      transport: "ws",
      maxReconnectAttempts: 2,
      reconnectBaseDelayMs: 10,
      reconnectMaxDelayMs: 20,
      onStatus: (s) => statuses.push(s),
    })
    await client.connect()
    await vi.runAllTimersAsync()

    // Force three closes; on the third we should be "failed".
    for (let i = 0; i < 3; i += 1) {
      const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1]
      ws.emit("close")
      await vi.advanceTimersByTimeAsync(30)
    }

    expect(statuses).toContain("failed")
    expect(client.currentStatus).toBe("failed")
  })

  it("explicit close prevents further reconnects", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>().mockResolvedValue({
      url: "/api/plugins/p/streams/s?ws_ticket=t",
      expires_at: 1,
    })
    const client = new PluginStreamClient("p", "plugin/p/s", {
      fetchTicket,
      transport: "ws",
      reconnectBaseDelayMs: 5,
    })
    await client.connect()
    await vi.runAllTimersAsync()
    client.close()
    FakeWebSocket.instances[0].emit("close")
    await vi.advanceTimersByTimeAsync(20)
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(client.currentStatus).toBe("closed")
  })

  it("terminal stream.closed event closes the client", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>().mockResolvedValue({
      url: "/api/plugins/p/streams/s?ws_ticket=t",
      expires_at: 1,
    })
    const client = new PluginStreamClient("p", "plugin/p/s", { fetchTicket, transport: "ws" })
    await client.connect()
    await vi.runAllTimersAsync()
    FakeWebSocket.instances[0].emit("open")
    FakeWebSocket.instances[0].emit("message", {
      data: JSON.stringify(makeEvent({ event_type: __testing__.TERMINAL_EVENT_TYPE })),
    })
    expect(client.currentStatus).toBe("closed")
    FakeWebSocket.instances[0].emit("close")
    await vi.advanceTimersByTimeAsync(5000)
    expect(FakeWebSocket.instances).toHaveLength(1)
  })

  it("backpressure drops oldest events when no handler is attached", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>().mockResolvedValue({
      url: "/api/plugins/p/streams/s?ws_ticket=t",
      expires_at: 1,
    })
    const client = new PluginStreamClient("p", "plugin/p/s", {
      fetchTicket,
      transport: "ws",
      maxBufferedEvents: 3,
    })
    await client.connect()
    await vi.runAllTimersAsync()
    const ws = FakeWebSocket.instances[0]
    ws.emit("open")
    for (let seq = 0; seq < 5; seq += 1) {
      ws.emit("message", { data: JSON.stringify(makeEvent({ seq })) })
    }
    const handler = vi.fn<(event: StreamEvent) => void>()
    client.onEvent(handler)
    // Trigger flush by emitting another (which will both buffer and immediately deliver
    // because handler is now attached at receive time)
    ws.emit("message", { data: JSON.stringify(makeEvent({ seq: 5 })) })

    // 5 came after handler attached (delivered live); 4 buffered → only 3 kept (2,3,4).
    // Order: flushed [2,3,4], then live [5] → [2,3,4,5].
    expect(handler.mock.calls.map(([e]) => e.seq)).toEqual([2, 3, 4, 5])
  })

  it("invalid frames are silently ignored", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>().mockResolvedValue({
      url: "/api/plugins/p/streams/s?ws_ticket=t",
      expires_at: 1,
    })
    const handler = vi.fn<(event: StreamEvent) => void>()
    const client = new PluginStreamClient("p", "plugin/p/s", { fetchTicket, transport: "ws" })
    client.onEvent(handler)
    await client.connect()
    await vi.runAllTimersAsync()
    const ws = FakeWebSocket.instances[0]
    ws.emit("open")
    ws.emit("message", { data: "not json" })
    ws.emit("message", { data: JSON.stringify({ not: "a stream event" }) })
    expect(handler).not.toHaveBeenCalled()
  })

  it("error in fetchTicket schedules a reconnect", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({
        url: "/api/plugins/p/streams/s?ws_ticket=t",
        expires_at: 1,
      })
    const errors: Error[] = []
    const client = new PluginStreamClient("p", "plugin/p/s", {
      fetchTicket,
      transport: "ws",
      reconnectBaseDelayMs: 50,
    })
    client.onError((e) => errors.push(e))
    await client.connect()
    await vi.runAllTimersAsync()
    expect(errors[0].message).toBe("network down")

    await vi.advanceTimersByTimeAsync(50)
    expect(FakeWebSocket.instances).toHaveLength(1)
  })
})

describe("PluginStreamClient (SSE transport)", () => {
  const originalWebSocket = globalThis.WebSocket
  const originalEventSource = globalThis.EventSource
  const originalLocation = globalThis.window?.location

  beforeEach(() => {
    vi.useFakeTimers()
    FakeWebSocket.instances = []
    FakeEventSource.instances = []
    globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket
    globalThis.EventSource = FakeEventSource as unknown as typeof EventSource
    if (typeof window !== "undefined") {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { protocol: "http:", host: "localhost" } as Location,
        writable: true,
      })
    }
  })

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket
    globalThis.EventSource = originalEventSource
    if (typeof window !== "undefined" && originalLocation) {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
        writable: true,
      })
    }
    vi.useRealTimers()
  })

  it("auto-detects SSE transport from /sse suffix and opens EventSource", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>().mockResolvedValue({
      url: "/api/plugins/p/streams/s/sse?ws_ticket=t",
      expires_at: 1,
    })
    const client = new PluginStreamClient("p", "plugin/p/s", { fetchTicket })
    await client.connect()
    await vi.runAllTimersAsync()
    expect(FakeWebSocket.instances).toHaveLength(0)
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0].url).toBe(
      "http://localhost/api/plugins/p/streams/s/sse?ws_ticket=t",
    )
  })

  it("EventSource error triggers reconnect", async () => {
    const fetchTicket = vi.fn<() => Promise<StreamTicket>>()
      .mockResolvedValueOnce({
        url: "/api/plugins/p/streams/s/sse?ws_ticket=t1",
        expires_at: 1,
      })
      .mockResolvedValueOnce({
        url: "/api/plugins/p/streams/s/sse?ws_ticket=t2",
        expires_at: 1,
      })
    const client = new PluginStreamClient("p", "plugin/p/s", {
      fetchTicket,
      reconnectBaseDelayMs: 100,
    })
    await client.connect()
    await vi.runAllTimersAsync()

    FakeEventSource.instances[0].emit("error")
    await vi.advanceTimersByTimeAsync(100)
    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.instances[1].url).toContain("ws_ticket=t2")
  })
})
