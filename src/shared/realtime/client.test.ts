import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createNodeWebSocket, createNodeWsUrl, createWebSocket, getWebSocketBaseUrl } from "@/shared/realtime/client"

const mocks = vi.hoisted(() => ({
  createWsTicketApi: vi.fn(),
  createDownloadTicketApi: vi.fn(),
  createNodeWsTicketApi: vi.fn(),
}))

vi.mock("@/shared/api/auth", () => ({
  createWsTicketApi: mocks.createWsTicketApi,
  createDownloadTicketApi: mocks.createDownloadTicketApi,
}))

vi.mock("@/shared/api/node_manager", () => ({
  createNodeWsTicketApi: mocks.createNodeWsTicketApi,
}))

class FakeWebSocket extends EventTarget {
  static instances: FakeWebSocket[] = []
  readyState = 0
  readonly sent: string[] = []

  constructor(readonly url: string) {
    super()
    FakeWebSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.readyState = 3
  }

  emit(type: string, event: Event = new Event(type)) {
    this.dispatchEvent(event)
  }
}

describe("realtime client", () => {
  const originalWebSocket = globalThis.WebSocket

  beforeEach(() => {
    vi.useFakeTimers()
    FakeWebSocket.instances = []
    mocks.createWsTicketApi.mockReset()
    mocks.createNodeWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockResolvedValueOnce({ data: { ticket: "ws-ticket-1" } })
      .mockResolvedValueOnce({ data: { ticket: "ws-ticket-2" } })
      .mockResolvedValueOnce({ data: { ticket: "ws-ticket-3" } })
      .mockResolvedValue({ data: { ticket: "ws-ticket-next" } })
    mocks.createNodeWsTicketApi
      .mockResolvedValueOnce({
        data: {
          ticket: "node-ticket-1",
          ws_url: "/ws/node/live/node-1/?ticket=node-ticket-1",
          expires_in: 30,
        },
      })
      .mockResolvedValueOnce({
        data: {
          ticket: "node-ticket-2",
          ws_url: "/ws/node/live/node-1/?ticket=node-ticket-2",
          expires_in: 30,
        },
      })
      .mockResolvedValue({
        data: {
          ticket: "node-ticket-next",
          ws_url: "/ws/node/live/node-1/?ticket=node-ticket-next",
          expires_in: 30,
        },
      })
    globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket
  })

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket
    vi.useRealTimers()
  })

  it("keeps reconnect state isolated per client", async () => {
    await createWebSocket("ws://localhost/ws/a", {
      autoReconnect: true,
      maxReconnectAttempts: 1,
    })
    await createWebSocket("ws://localhost/ws/b", {
      autoReconnect: true,
      maxReconnectAttempts: 1,
    })

    expect(FakeWebSocket.instances).toHaveLength(2)
    FakeWebSocket.instances[0].emit("close")
    FakeWebSocket.instances[1].emit("close")

    await vi.advanceTimersByTimeAsync(3000)

    expect(FakeWebSocket.instances).toHaveLength(4)
    expect(FakeWebSocket.instances.slice(2).map(socket => socket.url.split("?")[0]).sort())
      .toEqual(["ws://localhost/ws/a", "ws://localhost/ws/b"])
  })

  it("does not reconnect a client after explicit close", async () => {
    const client = await createWebSocket("ws://localhost/ws/a", {
      autoReconnect: true,
      maxReconnectAttempts: 1,
    })

    client.close()
    FakeWebSocket.instances[0].emit("close")
    await vi.advanceTimersByTimeAsync(3000)

    expect(FakeWebSocket.instances).toHaveLength(1)
  })

  it("uses one-time websocket tickets when connecting and reconnecting", async () => {
    await createWebSocket("ws://localhost/ws/a", {
      autoReconnect: true,
      maxReconnectAttempts: 1,
    })

    expect(FakeWebSocket.instances[0].url).toBe("ws://localhost/ws/a?ws_ticket=ws-ticket-1")
    expect(FakeWebSocket.instances[0].url).not.toContain("token=")

    FakeWebSocket.instances[0].emit("close")
    await vi.advanceTimersByTimeAsync(3000)

    expect(FakeWebSocket.instances).toHaveLength(2)
    expect(FakeWebSocket.instances[1].url).toBe("ws://localhost/ws/a?ws_ticket=ws-ticket-2")
    expect(mocks.createWsTicketApi).toHaveBeenNthCalledWith(1, { path: "/ws/a" })
    expect(mocks.createWsTicketApi).toHaveBeenNthCalledWith(2, { path: "/ws/a" })
  })

  it("retries initial websocket ticket acquisition when auto reconnect is enabled", async () => {
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockRejectedValueOnce(new Error("temporary auth outage"))
      .mockResolvedValueOnce({ data: { ticket: "ws-ticket-after-retry" } })

    const pendingClient = createWebSocket("ws://localhost/ws/a", {
      autoReconnect: true,
      maxReconnectAttempts: 1,
    })

    await Promise.resolve()
    expect(mocks.createWsTicketApi).toHaveBeenCalledTimes(1)
    expect(FakeWebSocket.instances).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(3000)
    const client = await pendingClient

    expect(mocks.createWsTicketApi).toHaveBeenCalledTimes(2)
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(FakeWebSocket.instances[0].url).toBe("ws://localhost/ws/a?ws_ticket=ws-ticket-after-retry")
    client.close()
  })

  it("continues reconnecting when websocket ticket acquisition fails during reconnect", async () => {
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockResolvedValueOnce({ data: { ticket: "ws-ticket-1" } })
      .mockRejectedValueOnce(new Error("temporary auth outage"))
      .mockResolvedValueOnce({ data: { ticket: "ws-ticket-3" } })

    await createWebSocket("ws://localhost/ws/a", {
      autoReconnect: true,
      maxReconnectAttempts: 2,
    })

    FakeWebSocket.instances[0].emit("close")
    await vi.advanceTimersByTimeAsync(3000)

    expect(mocks.createWsTicketApi).toHaveBeenCalledTimes(2)
    expect(FakeWebSocket.instances).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(3000)
    expect(FakeWebSocket.instances).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(3000)

    expect(mocks.createWsTicketApi).toHaveBeenCalledTimes(3)
    expect(FakeWebSocket.instances).toHaveLength(2)
    expect(FakeWebSocket.instances[1].url).toBe("ws://localhost/ws/a?ws_ticket=ws-ticket-3")
  })

  it("resolves one-time node ws tickets via POST /api/nodes/<uuid>/ws-ticket", async () => {
    mocks.createNodeWsTicketApi.mockReset()
    mocks.createNodeWsTicketApi.mockResolvedValueOnce({
      data: {
        ticket: "term-ticket-99",
        ws_url: "/ws/node/terminal/node-99/?ticket=term-ticket-99",
        expires_in: 30,
      },
    })

    const url = await createNodeWsUrl("node-99", { kind: "terminal", username: "root", cols: 120, rows: 40 })

    expect(mocks.createNodeWsTicketApi).toHaveBeenCalledWith("node-99", {
      kind: "terminal",
      username: "root",
      cols: 120,
      rows: 40,
    })
    expect(url).toBe(`${getWebSocketBaseUrl()}/ws/node/terminal/node-99/?ticket=term-ticket-99`)
  })

  it("re-requests a new one-time node ws ticket on gateway WebSocket reconnect", async () => {
    await createNodeWebSocket("node-1", { kind: "live" }, {
      autoReconnect: true,
      maxReconnectAttempts: 1,
    })

    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(FakeWebSocket.instances[0].url).toBe(`${getWebSocketBaseUrl()}/ws/node/live/node-1/?ticket=node-ticket-1`)

    FakeWebSocket.instances[0].emit("close")
    await vi.advanceTimersByTimeAsync(3000)

    expect(mocks.createNodeWsTicketApi).toHaveBeenCalledTimes(2)
    expect(FakeWebSocket.instances).toHaveLength(2)
    expect(FakeWebSocket.instances[1].url).toBe(`${getWebSocketBaseUrl()}/ws/node/live/node-1/?ticket=node-ticket-2`)
  })
})
