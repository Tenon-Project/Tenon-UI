import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  SCREEN_STREAM_EVENT,
  SCREEN_STREAM_PATH,
  createScreenStreamClient,
  type ScreenUpdateEvent,
} from "@/shared/realtime/screenStream"

const mocks = vi.hoisted(() => ({
  createWsTicketApi: vi.fn(),
}))

vi.mock("@/shared/api/auth", () => ({
  createWsTicketApi: mocks.createWsTicketApi,
}))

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

  emit(type: string, data = "") {
    this.dispatchEvent(new MessageEvent(type, { data }))
  }
}

describe("screen SSE client", () => {
  const originalEventSource = globalThis.EventSource
  const originalLocation = globalThis.window?.location

  beforeEach(() => {
    vi.useFakeTimers()
    FakeEventSource.instances = []
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockResolvedValueOnce({ data: { ticket: "screen-ticket-1", expires: 30 } })
      .mockResolvedValueOnce({ data: { ticket: "screen-ticket-2", expires: 30 } })
    globalThis.EventSource = FakeEventSource as unknown as typeof EventSource
    if (typeof window !== "undefined") {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { protocol: "http:", origin: "http://localhost", host: "localhost" } as Location,
        writable: true,
      })
    }
  })

  afterEach(() => {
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

  it("opens the ticketed screen SSE endpoint and forwards update events", async () => {
    const client = createScreenStreamClient()
    const handler = vi.fn<(event: ScreenUpdateEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    expect(mocks.createWsTicketApi).toHaveBeenCalledWith({
      purpose: "screen_stream",
      path: SCREEN_STREAM_PATH,
    })
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0].url).toBe(
      "http://localhost/api/screen/stream?ws_ticket=screen-ticket-1",
    )

    FakeEventSource.instances[0].emit(SCREEN_STREAM_EVENT, JSON.stringify({
      top: { total_count: 2 },
      body: { node: { cpu: 40 } },
      time: "2026-07-03 20:10:00",
    }))

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith({
      top: { total_count: 2 },
      body: { node: { cpu: 40 } },
      time: "2026-07-03 20:10:00",
    })

    FakeEventSource.instances[0].emit("open")
    expect(client.currentStatus).toBe("open")

    client.close()
    expect(client.currentStatus).toBe("closed")
  })

  it("deduplicates frames that share a backend SSE event id", async () => {
    const client = createScreenStreamClient()
    const handler = vi.fn<(event: ScreenUpdateEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    const payload = JSON.stringify({
      top: { total_count: 2 },
      _sse_event_id: "screen-dup-1",
    })
    FakeEventSource.instances[0].emit(SCREEN_STREAM_EVENT, payload)
    FakeEventSource.instances[0].emit(SCREEN_STREAM_EVENT, payload)

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it("reconnects with a fresh ticket after transport error", async () => {
    const client = createScreenStreamClient({
      reconnectBaseDelayMs: 100,
      reconnectMaxDelayMs: 200,
    })

    await client.connect()
    await vi.runAllTimersAsync()

    expect(FakeEventSource.instances).toHaveLength(1)
    FakeEventSource.instances[0].emit("error")

    await vi.advanceTimersByTimeAsync(100)

    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.instances[1].url).toContain("ws_ticket=screen-ticket-2")
  })
})
