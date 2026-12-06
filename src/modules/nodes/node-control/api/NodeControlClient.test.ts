import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockCreateAccessTokenWsUrl, mockGetNodeControlWebSocketUrl } = vi.hoisted(() => ({
  mockCreateAccessTokenWsUrl: vi.fn(),
  mockGetNodeControlWebSocketUrl: vi.fn(),
}))

vi.mock('@/shared/realtime/client', () => ({
  createSignedNodeControlWebSocket: (url: string) => new WebSocket(url),
  createAccessTokenWsUrl: mockCreateAccessTokenWsUrl,
  getNodeControlWebSocketUrl: mockGetNodeControlWebSocketUrl,
}))

import { NodeControlClient } from './NodeControlClient'

type MockSocket = {
  url: string
  readyState: number
  onopen: ((event: Event) => void) | null
  onmessage: ((event: MessageEvent) => void) | null
  onerror: ((event: Event) => void) | null
  onclose: ((event: CloseEvent) => void) | null
  send: ReturnType<typeof vi.fn>
  close: () => void
  open: () => void
  message: (payload: unknown) => void
  error: () => void
}

const createdSockets: MockSocket[] = []

class MockWebSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSED = 3
  url: string
  readyState = MockWebSocket.CONNECTING
  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null
  send = vi.fn()
  close = vi.fn(() => {
    this.readyState = MockWebSocket.CLOSED
    this.onclose?.(new Event('close') as CloseEvent)
  })

  open() {
    this.readyState = MockWebSocket.OPEN
    this.onopen?.(new Event('open'))
  }

  message(payload: unknown) {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(payload) }))
  }

  error() {
    this.onerror?.(new Event('error'))
  }

  constructor(url: string) {
    this.url = url
    createdSockets.push(this)
  }
}

describe('NodeControlClient', () => {
  beforeEach(() => {
    vi.useRealTimers()
    createdSockets.length = 0
    mockCreateAccessTokenWsUrl.mockReset()
    mockGetNodeControlWebSocketUrl.mockReset()
    vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket)
  })

  it('publishes an observable connection state from idle through open and manual disconnect', async () => {
    mockGetNodeControlWebSocketUrl.mockReturnValue(
      'ws://localhost:3001/ws/node/node_control/node-123/',
    )
    mockCreateAccessTokenWsUrl.mockResolvedValue(
      'ws://localhost:3001/ws/node/node_control/node-123/?ws_ticket=ws-ticket',
    )

    const client = new NodeControlClient()
    const states: string[] = []
    const unsubscribe = client.subscribeConnection((snapshot) => {
      states.push(snapshot.status)
    })

    const connecting = client.connect('node-123')
    expect(states).toEqual(['idle', 'connecting'])

    await connecting
    createdSockets[0].open()
    expect(states).toEqual(['idle', 'connecting', 'connected'])

    client.disconnect()
    expect(states.at(-1)).toBe('disconnected')
    unsubscribe()
  })

  it('reacquires a ticket and reconnects after an unexpected socket close', async () => {
    vi.useFakeTimers()
    mockGetNodeControlWebSocketUrl.mockReturnValue(
      'ws://localhost:3001/ws/node/node_control/node-123/',
    )
    mockCreateAccessTokenWsUrl
      .mockResolvedValueOnce('ws://localhost/control/node-123/?ws_ticket=first')
      .mockResolvedValueOnce('ws://localhost/control/node-123/?ws_ticket=second')

    const client = new NodeControlClient({ reconnectDelayMs: 25 })
    const states: string[] = []
    client.subscribeConnection((snapshot) => states.push(snapshot.status))

    await client.connect('node-123')
    createdSockets[0].open()
    createdSockets[0].close()

    expect(states.at(-1)).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(25)
    expect(createdSockets).toHaveLength(2)
    expect(mockCreateAccessTokenWsUrl).toHaveBeenCalledTimes(2)

    createdSockets[1].open()
    expect(states.at(-1)).toBe('connected')
    client.disconnect()
  })

  it('surfaces transport errors and still schedules recovery when close is not emitted', async () => {
    vi.useFakeTimers()
    mockGetNodeControlWebSocketUrl.mockReturnValue('ws://localhost/control/node-123/')
    mockCreateAccessTokenWsUrl
      .mockResolvedValueOnce('ws://localhost/control/node-123/?ws_ticket=first')
      .mockResolvedValueOnce('ws://localhost/control/node-123/?ws_ticket=second')

    const client = new NodeControlClient({ reconnectDelayMs: 20 })
    const snapshots: Array<{ status: string; error: string | null }> = []
    client.subscribeConnection((snapshot) => snapshots.push({
      status: snapshot.status,
      error: snapshot.error,
    }))

    await client.connect('node-123')
    createdSockets[0].open()
    createdSockets[0].error()

    expect(snapshots).toContainEqual({ status: 'error', error: 'WebSocket transport error' })
    // 首次故障后保留 error 状态，界面才能呈现故障原因；等到真正开始重试
    // 才切换为 reconnecting，避免错误态在同一轮任务里被覆盖掉。
    expect(snapshots.at(-1)).toEqual({
      status: 'error',
      error: 'WebSocket transport error',
    })
    await vi.advanceTimersByTimeAsync(20)
    expect(createdSockets).toHaveLength(2)
    expect(snapshots.at(-1)).toEqual({
      status: 'reconnecting',
      error: 'WebSocket transport error',
    })

    client.disconnect()
  })

  it('exposes typed subscribe and send without leaking the websocket', async () => {
    mockGetNodeControlWebSocketUrl.mockReturnValue(
      'ws://localhost:3001/ws/node/node_control/node-123/',
    )
    mockCreateAccessTokenWsUrl.mockResolvedValue(
      'ws://localhost:3001/ws/node/node_control/node-123/?ws_ticket=ws-ticket',
    )

    const client = new NodeControlClient()
    const nodeNames: string[] = []
    const unsubscribe = client.subscribe('init', (payload) => {
      nodeNames.push(payload.base_info.node_name)
    })

    await client.connect('node-123')
    const socket = createdSockets[0]
    socket.open()
    socket.message({
      action: 'init',
      data: {
        base_info: { node_uuid: 'node-123', node_name: 'worker-01', node_online: true },
        usage: null,
      },
    })

    expect(nodeNames).toEqual(['worker-01'])
    expect(client.send('process_list:load', { tree_mode: true })).toBe(true)
    expect('getSocket' in client).toBe(false)

    unsubscribe()
    client.disconnect()
    expect(client.send('process_list:load', {})).toBe(false)
  })

  it('keeps one active transport and ignores the previous node after switching', async () => {
    mockGetNodeControlWebSocketUrl.mockImplementation((nodeUuid: string) => (
      `ws://localhost:3001/ws/node/node_control/${nodeUuid}/`
    ))
    mockCreateAccessTokenWsUrl.mockImplementation(async (url: string) => `${url}?ws_ticket=ticket`)

    const client = new NodeControlClient()
    const nodeNames: string[] = []
    client.subscribe('init', (payload) => nodeNames.push(payload.base_info.node_name))

    await client.connect('node-a')
    const first = createdSockets[0]
    first.open()

    await client.connect('node-b')
    const second = createdSockets[1]
    second.open()

    expect(first.close).toHaveBeenCalledOnce()
    expect(createdSockets).toHaveLength(2)
    first.message({ action: 'init', data: { base_info: { node_name: 'stale-a' } } })
    second.message({ action: 'init', data: { base_info: { node_name: 'current-b' } } })
    expect(nodeNames).toEqual(['current-b'])

    client.disconnect()
  })

  it('connects through the shared node control url with access-token auth', async () => {
    mockGetNodeControlWebSocketUrl.mockReturnValue(
      'ws://localhost:3001/ws/node/node_control/node-123/',
    )
    mockCreateAccessTokenWsUrl.mockResolvedValue(
      'ws://localhost:3001/ws/node/node_control/node-123/?token=access-token',
    )

    const client = new NodeControlClient()
    await client.connect('node-123')

    expect(mockGetNodeControlWebSocketUrl).toHaveBeenCalledWith('node-123')
    // 只传 URL：长期会话必须走 access token 建连，票据的 60 秒有效期
    // 会让连接被服务端周期性关闭。
    expect(mockCreateAccessTokenWsUrl).toHaveBeenCalledWith(
      'ws://localhost:3001/ws/node/node_control/node-123/',
    )
    expect(createdSockets).toHaveLength(1)
    expect(createdSockets[0].url).toBe(
      'ws://localhost:3001/ws/node/node_control/node-123/?token=access-token',
    )
  })

  it('sends node control requests with backend action names', async () => {
    mockGetNodeControlWebSocketUrl.mockReturnValue(
      'ws://localhost:3001/ws/node/node_control/node-123/',
    )
    mockCreateAccessTokenWsUrl.mockResolvedValue(
      'ws://localhost:3001/ws/node/node_control/node-123/?ws_ticket=ws-ticket',
    )

    const client = new NodeControlClient()
    await client.connect('node-123')

    const socket = createdSockets[0]
    socket.open()
    client.requestProcessList({ tree_mode: true })
    client.queryPerformance({
      device: 'cpu',
      start_time: '2026-05-25 00:00:00',
      end_time: '2026-05-25 23:59:59',
    })
    client.terminalClose()

    expect(socket.send).toHaveBeenNthCalledWith(
      1,
      JSON.stringify({
        action: 'process_list:load',
        data: { tree_mode: true },
      }),
    )
    expect(socket.send).toHaveBeenNthCalledWith(
      2,
      JSON.stringify({
        action: 'performance_record:load',
        data: {
          device: 'cpu',
          start_time: '2026-05-25 00:00:00',
          end_time: '2026-05-25 23:59:59',
        },
      }),
    )
    expect(socket.send).toHaveBeenNthCalledWith(
      3,
      JSON.stringify({ action: 'terminal:close' }),
    )
  })
})
