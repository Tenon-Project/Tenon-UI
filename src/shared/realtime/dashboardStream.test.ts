import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  DASHBOARD_ALARM_COUNT_CHANGE_EVENT,
  DASHBOARD_NODE_COUNT_CHANGE_EVENT,
  DASHBOARD_STREAM_PATH,
  createDashboardStreamClient,
  type DashboardStreamEvent,
} from "@/shared/realtime/dashboardStream"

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

describe("dashboard SSE client", () => {
  const originalEventSource = globalThis.EventSource
  const originalLocation = globalThis.window?.location

  beforeEach(() => {
    vi.useFakeTimers()
    FakeEventSource.instances = []
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockResolvedValueOnce({ data: { ticket: "dashboard-ticket-1", expires: 30 } })
      .mockResolvedValueOnce({ data: { ticket: "dashboard-ticket-2", expires: 30 } })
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

  it("opens the ticketed SSE endpoint and forwards dashboard node count events", async () => {
    const client = createDashboardStreamClient()
    const handler = vi.fn<(event: DashboardStreamEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    expect(mocks.createWsTicketApi).toHaveBeenCalledWith({
      purpose: "dashboard_stream",
      path: DASHBOARD_STREAM_PATH,
    })
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0].url).toBe(
      "http://localhost/api/dashboard/stream?ws_ticket=dashboard-ticket-1",
    )

    FakeEventSource.instances[0].emit(DASHBOARD_NODE_COUNT_CHANGE_EVENT, JSON.stringify({
      total: 3,
      online: 2,
      offline: 1,
    }))

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith({
      type: DASHBOARD_NODE_COUNT_CHANGE_EVENT,
      total: 3,
      online: 2,
      offline: 1,
    })

    FakeEventSource.instances[0].emit("open")
    expect(client.currentStatus).toBe("open")

    client.close()
    expect(client.currentStatus).toBe("closed")
  })

  it("parses dashboard alarm events sent as JSON strings by django-eventstream", async () => {
    const client = createDashboardStreamClient()
    const handler = vi.fn<(event: DashboardStreamEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    FakeEventSource.instances[0].emit(DASHBOARD_ALARM_COUNT_CHANGE_EVENT, JSON.stringify(JSON.stringify({
      total: 5,
    })))

    expect(handler).toHaveBeenCalledWith({
      type: DASHBOARD_ALARM_COUNT_CHANGE_EVENT,
      total: 5,
    })
  })

  it("deduplicates frames that share a backend SSE event id", async () => {
    const client = createDashboardStreamClient()
    const handler = vi.fn<(event: DashboardStreamEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    const payload = JSON.stringify({
      type: DASHBOARD_NODE_COUNT_CHANGE_EVENT,
      total: 4,
      online: 3,
      offline: 1,
      _sse_event_id: "dashboard-dup-1",
    })
    FakeEventSource.instances[0].emit(DASHBOARD_NODE_COUNT_CHANGE_EVENT, payload)
    FakeEventSource.instances[0].emit("message", payload)

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it("reconnects with a fresh ticket after transport error", async () => {
    const client = createDashboardStreamClient({
      reconnectBaseDelayMs: 100,
      reconnectMaxDelayMs: 200,
    })

    await client.connect()
    await vi.runAllTimersAsync()

    expect(FakeEventSource.instances).toHaveLength(1)
    FakeEventSource.instances[0].emit("error")

    await vi.advanceTimersByTimeAsync(100)

    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.instances[1].url).toContain("ws_ticket=dashboard-ticket-2")
  })
})
