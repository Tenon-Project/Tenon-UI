import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  INSTALL_PROGRESS_EVENT,
  INSTALL_PROGRESS_STREAM_PATH,
  InstallProgressStreamClient,
  __testing__,
} from "@/shared/realtime/installProgressStream"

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

describe("install progress SSE client", () => {
  const originalEventSource = globalThis.EventSource
  const originalLocation = globalThis.window?.location

  beforeEach(() => {
    vi.useFakeTimers()
    FakeEventSource.instances = []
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

  it("connects directly to the pre-auth install stream path", () => {
    const client = new InstallProgressStreamClient()
    client.connect()

    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0].url).toContain(INSTALL_PROGRESS_STREAM_PATH)
    client.close()
    expect(FakeEventSource.instances[0].closed).toBe(true)
  })

  it("dispatches typed install progress events to handlers", () => {
    const client = new InstallProgressStreamClient()
    const handler = vi.fn()
    client.onEvent(handler)
    client.connect()

    const source = FakeEventSource.instances[0]
    source.emit("open")
    source.emit(
      INSTALL_PROGRESS_EVENT,
      JSON.stringify({ step: "migrate", status: "complete", steps: [{ step: "migrate", status: "complete" }] }),
    )

    expect(handler).toHaveBeenCalledTimes(1)
    const event = handler.mock.calls[0][0]
    expect(event.type).toBe(INSTALL_PROGRESS_EVENT)
    expect(event.step).toBe("migrate")
    expect(event.steps).toHaveLength(1)
    client.close()
  })

  it("ignores duplicate events sharing the same sse event id", () => {
    const client = new InstallProgressStreamClient()
    const handler = vi.fn()
    client.onEvent(handler)
    client.connect()

    const source = FakeEventSource.instances[0]
    source.emit("open")
    const payload = JSON.stringify({ step: "migrate", status: "complete", _sse_event_id: "dup-1" })
    source.emit(INSTALL_PROGRESS_EVENT, payload)
    source.emit("message", payload)

    expect(handler).toHaveBeenCalledTimes(1)
    client.close()
  })

  it("drops malformed frames without dispatching", () => {
    const client = new InstallProgressStreamClient()
    const handler = vi.fn()
    client.onEvent(handler)
    client.connect()

    const source = FakeEventSource.instances[0]
    source.emit("open")
    source.emit(INSTALL_PROGRESS_EVENT, "not-json")
    source.emit(INSTALL_PROGRESS_EVENT, JSON.stringify("string-frame"))

    expect(handler).not.toHaveBeenCalled()
    client.close()
  })

  it("reconnects with exponential backoff after transport errors", () => {
    const client = new InstallProgressStreamClient({ reconnectBaseDelayMs: 100, reconnectMaxDelayMs: 400 })
    client.connect()

    FakeEventSource.instances[0].emit("error")
    expect(vi.getTimerCount()).toBe(1)

    vi.advanceTimersByTime(100)
    expect(FakeEventSource.instances).toHaveLength(2)

    FakeEventSource.instances[1].emit("error")
    vi.advanceTimersByTime(200)
    expect(FakeEventSource.instances).toHaveLength(3)
    client.close()
  })

  it("stops reconnecting after max attempts and reports failed status", () => {
    const statuses: string[] = []
    const client = new InstallProgressStreamClient({
      maxReconnectAttempts: 2,
      reconnectBaseDelayMs: 10,
      reconnectMaxDelayMs: 10,
      onStatus: (status) => statuses.push(status),
    })
    client.connect()

    for (let round = 0; round < 3; round += 1) {
      FakeEventSource.instances[FakeEventSource.instances.length - 1].emit("error")
      vi.advanceTimersByTime(10)
    }

    expect(statuses[statuses.length - 1]).toBe("failed")
    expect(FakeEventSource.instances).toHaveLength(3)
    client.close()
  })

  it("parses string-framed json payloads", () => {
    const nested = __testing__.safeParseEvent(JSON.stringify(JSON.stringify({ step: "seed_admin", status: "pending" })))
    expect(nested?.step).toBe("seed_admin")

    const absolute = __testing__.toAbsoluteUrl("/api/install/stream/sse")
    expect(absolute).toBe("http://localhost/api/install/stream/sse")
  })
})
