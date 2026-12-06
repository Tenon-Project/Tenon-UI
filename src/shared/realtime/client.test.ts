import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { attachNodeControlSigning, createWebSocket } from "@/shared/realtime/client"

const mocks = vi.hoisted(() => ({
  createWsTicketApi: vi.fn(),
  createDownloadTicketApi: vi.fn(),
  fetchWsSigningKeyApi: vi.fn(),
}))

vi.mock("@/shared/api/auth", () => ({
  createWsTicketApi: mocks.createWsTicketApi,
  createDownloadTicketApi: mocks.createDownloadTicketApi,
  fetchWsSigningKeyApi: mocks.fetchWsSigningKeyApi,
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
    mocks.fetchWsSigningKeyApi.mockReset()
    mocks.createWsTicketApi
      .mockResolvedValueOnce({ data: { ticket: "ws-ticket-1" } })
      .mockResolvedValueOnce({ data: { ticket: "ws-ticket-2" } })
      .mockResolvedValueOnce({ data: { ticket: "ws-ticket-3" } })
      .mockResolvedValue({ data: { ticket: "ws-ticket-next" } })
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
    expect(FakeWebSocket.instances[2].url).toContain("/ws/a")
    expect(FakeWebSocket.instances[3].url).toContain("/ws/b")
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

    expect(mocks.createWsTicketApi).toHaveBeenCalledTimes(3)
    expect(FakeWebSocket.instances).toHaveLength(2)
    expect(FakeWebSocket.instances[1].url).toBe("ws://localhost/ws/a?ws_ticket=ws-ticket-3")
  })

  it("signs critical node control actions with the websocket session key", async () => {
    mocks.fetchWsSigningKeyApi.mockResolvedValue({
      data: { key: "browser-session-secret", algorithm: "hmac-sha512" },
    })

    const ws = attachNodeControlSigning(new FakeWebSocket("ws://localhost/ws/node") as unknown as WebSocket) as unknown as FakeWebSocket

    ws.emit("message", new MessageEvent("message", {
      data: JSON.stringify({
        action: "security:signing_session",
        data: { token: "session-token-abc" },
      }),
    }))

    // Wait for the async REST fetch to resolve.
    await vi.waitFor(() => {
    expect(mocks.fetchWsSigningKeyApi).toHaveBeenCalledWith("session-token-abc")
    })
    // Flush microtasks so the promise callback sets signingKey.
    await Promise.resolve()
    await Promise.resolve()

    ws.send(JSON.stringify({
      action: "terminal:login",
      data: { username: "root" },
    }))

    const sent = JSON.parse(ws.sent[0])
    expect(sent.action).toBe("terminal:login")
    expect(sent._sign.signature).toMatch(/^[a-f0-9]{128}$/)
    expect(sent._sign.nonce).toMatch(/^[a-f0-9]{32}$/)
  }, 15000)

  it("does not silently send critical node control actions before receiving the session key", () => {
    const ws = attachNodeControlSigning(new FakeWebSocket("ws://localhost/ws/node") as unknown as WebSocket) as unknown as FakeWebSocket

    ws.send(JSON.stringify({
      action: "node_file:write",
      data: { path: "/tmp/a", content: "x" },
    }))

    // 密钥未就绪时既不能裸发（会被节点判为缺签名），也不能丢弃：
    // 必须暂存，等密钥到达后补发。
    expect(ws.sent).toHaveLength(0)
  })

  it("flushes queued critical actions once the session key arrives", async () => {
    let resolveKey: (value: { data: { key: string } }) => void = () => undefined
    mocks.fetchWsSigningKeyApi.mockReturnValue(new Promise((resolve) => {
      resolveKey = resolve as (value: { data: { key: string } }) => void
    }))

    const ws = attachNodeControlSigning(new FakeWebSocket("ws://localhost/ws/node") as unknown as WebSocket) as unknown as FakeWebSocket

    // 首屏在签名会话到达前就发请求：应被暂存而不是抛错丢弃。
    ws.send(JSON.stringify({ action: "terminal:login", data: { username: "root" } }))
    ws.send(JSON.stringify({ action: "process_list:kill", data: { pid: 1 } }))
    expect(ws.sent).toHaveLength(0)

    ws.emit("message", new MessageEvent("message", {
      data: JSON.stringify({
        action: "security:signing_session",
        data: { token: "session-token-abc" },
      }),
    }))
    await vi.waitFor(() => expect(mocks.fetchWsSigningKeyApi).toHaveBeenCalled())
    resolveKey({ data: { key: "browser-session-secret" } })

    await vi.waitFor(() => expect(ws.sent).toHaveLength(2))
    // 补发顺序与调用顺序一致，且每条都带签名。
    expect(ws.sent.map((raw) => JSON.parse(raw).action)).toEqual([
      "terminal:login",
      "process_list:kill",
    ])
    for (const raw of ws.sent) {
      expect(JSON.parse(raw)._sign.signature).toMatch(/^[a-f0-9]{128}$/)
    }
  })

  it("drops queued actions when the socket closes before the session key arrives", () => {
    mocks.fetchWsSigningKeyApi.mockReturnValue(new Promise(() => {}))

    const ws = attachNodeControlSigning(new FakeWebSocket("ws://localhost/ws/node") as unknown as WebSocket) as unknown as FakeWebSocket
    ws.send(JSON.stringify({ action: "terminal:login", data: {} }))
    ws.emit("close")

    // 连接已关闭，后续再发必须显式报错，不能静默吞掉。
    expect(() => ws.send(JSON.stringify({ action: "terminal:login", data: {} })))
      .toThrow("socket closed before signing key")
    expect(ws.sent).toHaveLength(0)
  })
})
