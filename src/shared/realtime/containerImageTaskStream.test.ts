import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  CONTAINER_IMAGE_TASK_STREAM_EVENT,
  CONTAINER_IMAGE_TASK_STREAM_PATH,
  createContainerImageTaskStreamClient,
  type ContainerImageTaskChangedEvent,
} from "@/shared/realtime/containerImageTaskStream"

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

describe("container image task SSE client", () => {
  const originalEventSource = globalThis.EventSource
  const originalLocation = globalThis.window?.location

  beforeEach(() => {
    vi.useFakeTimers()
    FakeEventSource.instances = []
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockResolvedValueOnce({ data: { ticket: "task-ticket-1", expires: 30 } })
      .mockResolvedValueOnce({ data: { ticket: "task-ticket-2", expires: 30 } })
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

  it("opens the ticketed SSE endpoint and forwards named task events", async () => {
    const client = createContainerImageTaskStreamClient()
    const handler = vi.fn<(event: ContainerImageTaskChangedEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    expect(mocks.createWsTicketApi).toHaveBeenCalledWith({
      purpose: "container_image_tasks",
      path: CONTAINER_IMAGE_TASK_STREAM_PATH,
    })
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0].url).toBe(
      "http://localhost/api/container-images/streams/tasks/sse?ws_ticket=task-ticket-1",
    )

    FakeEventSource.instances[0].emit(CONTAINER_IMAGE_TASK_STREAM_EVENT, JSON.stringify({
      task_type: "import",
      task_id: "task-1",
      status: "running",
    }))

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith({
      task_type: "import",
      task_id: "task-1",
      status: "running",
    })
    expect(client.currentStatus).toBe("connecting")

    FakeEventSource.instances[0].emit("open")
    expect(client.currentStatus).toBe("open")

    client.close()
    expect(client.currentStatus).toBe("closed")
  })

  it("deduplicates frames that share a backend SSE event id", async () => {
    const client = createContainerImageTaskStreamClient()
    const handler = vi.fn<(event: ContainerImageTaskChangedEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    const payload = JSON.stringify({
      task_type: "import",
      task_id: "task-dup-1",
      status: "running",
      _sse_event_id: "container-image-dup-1",
    })
    FakeEventSource.instances[0].emit(CONTAINER_IMAGE_TASK_STREAM_EVENT, payload)
    FakeEventSource.instances[0].emit(CONTAINER_IMAGE_TASK_STREAM_EVENT, payload)

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it("reconnects with a fresh ticket after transport error", async () => {
    const client = createContainerImageTaskStreamClient({
      reconnectBaseDelayMs: 100,
      reconnectMaxDelayMs: 200,
    })

    await client.connect()
    await vi.runAllTimersAsync()

    expect(FakeEventSource.instances).toHaveLength(1)
    FakeEventSource.instances[0].emit("error")

    await vi.advanceTimersByTimeAsync(100)

    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.instances[1].url).toContain("ws_ticket=task-ticket-2")
  })

  it("retries when initial SSE ticket acquisition fails", async () => {
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockRejectedValueOnce(new Error("temporary auth outage"))
      .mockResolvedValueOnce({ data: { ticket: "task-ticket-after-retry", expires: 30 } })

    const errors: Error[] = []
    const statuses: string[] = []
    const client = createContainerImageTaskStreamClient({
      reconnectBaseDelayMs: 100,
      onError: (error) => errors.push(error),
      onStatus: (status) => statuses.push(status),
    })

    await client.connect()

    expect(errors[0].message).toBe("temporary auth outage")
    expect(statuses).toEqual(["connecting", "reconnecting"])
    expect(FakeEventSource.instances).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(100)

    expect(mocks.createWsTicketApi).toHaveBeenCalledTimes(2)
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0].url).toBe(
      "http://localhost/api/container-images/streams/tasks/sse?ws_ticket=task-ticket-after-retry",
    )
  })

  it("does not reconnect after explicit close", async () => {
    const client = createContainerImageTaskStreamClient({
      reconnectBaseDelayMs: 100,
    })

    await client.connect()
    await vi.runAllTimersAsync()

    client.close()
    FakeEventSource.instances[0].emit("error")

    await vi.advanceTimersByTimeAsync(200)

    expect(FakeEventSource.instances).toHaveLength(1)
    expect(client.currentStatus).toBe("closed")
  })
})
