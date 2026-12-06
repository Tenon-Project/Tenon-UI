import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  MESSAGE_STREAM_EVENT,
  MESSAGE_STREAM_PATH,
  MESSAGE_STREAM_PURPOSE,
  createMessageNotificationStreamClient,
  type MessageNotifyEvent,
} from "@/shared/realtime/messageNotificationStream"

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

describe("message notification SSE client", () => {
  const originalEventSource = globalThis.EventSource
  const originalLocation = globalThis.window?.location

  it('does not reopen a closed stream when its ticket arrives late', async () => {
    const pending = Promise.withResolvers<{ url: string; expires_at: number }>()
    const client = createMessageNotificationStreamClient({ fetchTicket: () => pending.promise })
    const connecting = client.connect()
    client.close()
    pending.resolve({ url: '/late-ticket', expires_at: 30 })
    await connecting
    expect(FakeEventSource.instances).toHaveLength(0)
    expect(client.currentStatus).toBe('closed')
  })

  it('ignores rejection of a ticket requested by a closed stream', async () => {
    const pending = Promise.withResolvers<{ url: string; expires_at: number }>()
    const onError = vi.fn()
    const client = createMessageNotificationStreamClient({ fetchTicket: () => pending.promise, onError })
    const connecting = client.connect()
    client.close()
    pending.reject(new Error('late network error'))
    await connecting
    expect(onError).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    expect(client.currentStatus).toBe('closed')
  })

  it('keeps only the latest connect attempt and ignores events from closed transports', async () => {
    const first = Promise.withResolvers<{ url: string; expires_at: number }>()
    const second = Promise.withResolvers<{ url: string; expires_at: number }>()
    const fetchTicket = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const client = createMessageNotificationStreamClient({ fetchTicket })
    const handler = vi.fn()
    client.onEvent(handler)
    const stale = client.connect()
    const current = client.connect()
    second.resolve({ url: '/current', expires_at: 30 })
    await current
    first.resolve({ url: '/stale', expires_at: 30 })
    await stale
    expect(FakeEventSource.instances).toHaveLength(1)
    client.close()
    FakeEventSource.instances[0].emit(MESSAGE_STREAM_EVENT, JSON.stringify({ type: 'unread', data: 77 }))
    expect(handler).not.toHaveBeenCalled()
  })

  beforeEach(() => {
    vi.useFakeTimers()
    FakeEventSource.instances = []
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockResolvedValueOnce({ data: { ticket: "msg-ticket-1", expires: 30 } })
      .mockResolvedValueOnce({ data: { ticket: "msg-ticket-2", expires: 30 } })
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

  it("opens the ticketed SSE endpoint and forwards message.notify events", async () => {
    const client = createMessageNotificationStreamClient()
    const handler = vi.fn<(event: MessageNotifyEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    expect(mocks.createWsTicketApi).toHaveBeenCalledWith({
      purpose: MESSAGE_STREAM_PURPOSE,
      path: MESSAGE_STREAM_PATH,
    })
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0].url).toBe(
      "http://localhost/api/messages/stream/sse?ws_ticket=msg-ticket-1",
    )

    FakeEventSource.instances[0].emit(MESSAGE_STREAM_EVENT, JSON.stringify({
      type: "newMessage",
      data: 5,
    }))

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith({
      type: "newMessage",
      data: 5,
    })
    expect(client.currentStatus).toBe("connecting")

    FakeEventSource.instances[0].emit("open")
    expect(client.currentStatus).toBe("open")

    client.close()
    expect(client.currentStatus).toBe("closed")
  })

  it("handles unread type events", async () => {
    const client = createMessageNotificationStreamClient()
    const handler = vi.fn<(event: MessageNotifyEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    FakeEventSource.instances[0].emit("open")
    FakeEventSource.instances[0].emit(MESSAGE_STREAM_EVENT, JSON.stringify({
      type: "unread",
      data: 0,
    }))

    expect(handler).toHaveBeenCalledWith({
      type: "unread",
      data: 0,
    })
  })

  it("deduplicates frames that share a backend SSE event id", async () => {
    const client = createMessageNotificationStreamClient()
    const handler = vi.fn<(event: MessageNotifyEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    const payload = JSON.stringify({
      type: "newMessage",
      data: 2,
      _sse_event_id: "message-dup-1",
    })
    FakeEventSource.instances[0].emit(MESSAGE_STREAM_EVENT, payload)
    FakeEventSource.instances[0].emit(MESSAGE_STREAM_EVENT, payload)

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it("reconnects with a fresh ticket after transport error", async () => {
    const client = createMessageNotificationStreamClient({
      reconnectBaseDelayMs: 100,
      reconnectMaxDelayMs: 200,
    })

    await client.connect()
    await vi.runAllTimersAsync()

    expect(FakeEventSource.instances).toHaveLength(1)
    FakeEventSource.instances[0].emit("error")

    await vi.advanceTimersByTimeAsync(100)

    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.instances[1].url).toContain("ws_ticket=msg-ticket-2")
  })

  it("retries when initial SSE ticket acquisition fails", async () => {
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockRejectedValueOnce(new Error("temporary auth outage"))
      .mockResolvedValueOnce({ data: { ticket: "msg-ticket-after-retry", expires: 30 } })

    const errors: Error[] = []
    const statuses: string[] = []
    const client = createMessageNotificationStreamClient({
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
      "http://localhost/api/messages/stream/sse?ws_ticket=msg-ticket-after-retry",
    )
  })

  it("does not reconnect when SSE ticket acquisition fails with authentication error", async () => {
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi.mockRejectedValue({
      response: {
        status: 401,
        data: { code: "NOT_AUTHENTICATED" },
      },
    })

    const statuses: string[] = []
    const client = createMessageNotificationStreamClient({
      reconnectBaseDelayMs: 100,
      onStatus: (status) => statuses.push(status),
    })

    await client.connect()
    await vi.advanceTimersByTimeAsync(500)

    expect(mocks.createWsTicketApi).toHaveBeenCalledTimes(1)
    expect(FakeEventSource.instances).toHaveLength(0)
    expect(statuses).toEqual(["connecting", "failed"])
    expect(client.currentStatus).toBe("failed")
  })

  it("does not reconnect after explicit close", async () => {
    const client = createMessageNotificationStreamClient({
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

  it("ignores malformed event data", async () => {
    const client = createMessageNotificationStreamClient()
    const handler = vi.fn<(event: MessageNotifyEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    FakeEventSource.instances[0].emit("open")

    FakeEventSource.instances[0].emit(MESSAGE_STREAM_EVENT, "not json")
    FakeEventSource.instances[0].emit(MESSAGE_STREAM_EVENT, JSON.stringify({ wrong: "shape" }))
    FakeEventSource.instances[0].emit(MESSAGE_STREAM_EVENT, JSON.stringify({ type: "unknown", data: 1 }))

    expect(handler).not.toHaveBeenCalled()
  })

  it("enters recovery phase after fast retries exhausted and keeps retrying at fixed interval", async () => {
    // 快速重试 2 次，之后进入恢复阶段（间隔 500ms）
    mocks.createWsTicketApi.mockReset()
    let callCount = 0
    mocks.createWsTicketApi.mockImplementation(() => {
      callCount++
      return Promise.reject(new Error("502 Bad Gateway"))
    })

    const statuses: string[] = []
    const client = createMessageNotificationStreamClient({
      maxReconnectAttempts: 2,
      reconnectBaseDelayMs: 100,
      reconnectMaxDelayMs: 200,
      recoveryIntervalMs: 500,
      onStatus: (s) => statuses.push(s),
    })

    await client.connect()
    // 第 1 次立即失败 (connecting)
    await vi.advanceTimersByTimeAsync(100)
    // 第 2 次快速重试 (reconnecting, delay=100ms)
    await vi.advanceTimersByTimeAsync(200)
    // 第 3 次快速重试 (reconnecting, delay=200ms)

    // 快速重试耗尽，应进入恢复阶段
    expect(callCount).toBe(3) // initial + 2 fast retries

    // 恢复阶段：500ms 后再次尝试
    await vi.advanceTimersByTimeAsync(500)
    expect(callCount).toBe(4)

    await vi.advanceTimersByTimeAsync(500)
    expect(callCount).toBe(5)

    // 模拟服务恢复 — ticket 获取成功
    const fakeSource = new FakeEventSource("http://localhost/recovery")
    mocks.createWsTicketApi.mockResolvedValueOnce({
      data: { ticket: "recovery-ticket", expires: 30 },
    })
    // 需要替换 EventSource 构造来捕获恢复阶段的连接
    const originalES = globalThis.EventSource
    const recoverySource = fakeSource
    let capturedUrl = ""
    globalThis.EventSource = class extends EventTarget {
      closed = false
      constructor(readonly url: string) {
        super()
        capturedUrl = url
      }
      close() { this.closed = true }
    } as unknown as typeof EventSource

    await vi.advanceTimersByTimeAsync(500)
    expect(capturedUrl).toContain("ws_ticket=recovery-ticket")
    expect(client.currentStatus).toBe("reconnecting")

    // open 事件触发后状态变为 open
    globalThis.EventSource = originalES
    client.close()
  })

  it("stops recovery phase on explicit close", async () => {
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi.mockRejectedValue(new Error("502"))

    const client = createMessageNotificationStreamClient({
      maxReconnectAttempts: 1,
      reconnectBaseDelayMs: 100,
      recoveryIntervalMs: 500,
    })

    await client.connect()
    await vi.advanceTimersByTimeAsync(100)
    // 进入恢复阶段

    client.close()
    expect(client.currentStatus).toBe("closed")

    // 恢复阶段不应继续重试
    const beforeCallCount = mocks.createWsTicketApi.mock.calls.length
    await vi.advanceTimersByTimeAsync(1000)
    expect(mocks.createWsTicketApi.mock.calls.length).toBe(beforeCallCount)
  })
})
