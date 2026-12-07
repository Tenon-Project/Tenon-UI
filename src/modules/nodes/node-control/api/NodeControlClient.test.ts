import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockCreateNodeWsUrl, mockGetNodeOverviewApi } = vi.hoisted(() => ({
  mockCreateNodeWsUrl: vi.fn(),
  mockGetNodeOverviewApi: vi.fn(),
}))

vi.mock('@/shared/realtime/client', () => ({
  createNodeWsUrl: mockCreateNodeWsUrl,
}))

vi.mock('@/shared/api/node_manager', () => ({
  getNodeOverviewApi: mockGetNodeOverviewApi,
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
    mockCreateNodeWsUrl.mockReset()
    mockGetNodeOverviewApi.mockReset()
    mockGetNodeOverviewApi.mockResolvedValue({
      data: {
        base_info: { node_uuid: 'node-123', node_name: 'worker-01', node_online: true },
        usage: null,
      },
    })
    vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket)
  })

  it('publishes an observable connection state from idle through open and manual disconnect', async () => {
    mockCreateNodeWsUrl.mockResolvedValue(
      'ws://localhost:3001/ws/node/live/node-123/?ticket=live-ticket-1',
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

  it('reacquires a fresh live ws-ticket and reconnects after an unexpected socket close', async () => {
    vi.useFakeTimers()
    mockCreateNodeWsUrl
      .mockResolvedValueOnce('ws://localhost/ws/node/live/node-123/?ticket=first')
      .mockResolvedValueOnce('ws://localhost/ws/node/live/node-123/?ticket=second')

    const client = new NodeControlClient({ reconnectDelayMs: 25 })
    const states: string[] = []
    client.subscribeConnection((snapshot) => states.push(snapshot.status))

    await client.connect('node-123')
    createdSockets[0].open()
    createdSockets[0].close()

    expect(states.at(-1)).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(25)
    expect(createdSockets).toHaveLength(2)
    expect(mockCreateNodeWsUrl).toHaveBeenCalledTimes(2)
    expect(mockCreateNodeWsUrl).toHaveBeenNthCalledWith(1, 'node-123', { kind: 'live' })
    expect(mockCreateNodeWsUrl).toHaveBeenNthCalledWith(2, 'node-123', { kind: 'live' })

    createdSockets[1].open()
    expect(states.at(-1)).toBe('connected')
    client.disconnect()
  })

  it('surfaces transport errors and still schedules recovery when close is not emitted', async () => {
    vi.useFakeTimers()
    mockCreateNodeWsUrl
      .mockResolvedValueOnce('ws://localhost/ws/node/live/node-123/?ticket=first')
      .mockResolvedValueOnce('ws://localhost/ws/node/live/node-123/?ticket=second')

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

  it('loads overview REST snapshot on open and dispatches live telemetry without leaking the websocket', async () => {
    mockCreateNodeWsUrl.mockResolvedValue(
      'ws://localhost:3001/ws/node/live/node-123/?ticket=live-ticket',
    )

    const client = new NodeControlClient()
    const nodeNames: string[] = []
    const usages: unknown[] = []
    const unsubscribeInit = client.subscribe('init', (payload) => {
      nodeNames.push(payload.base_info.node_name)
    })
    const unsubscribeUsage = client.subscribe('node:update_usage_data', (payload) => {
      usages.push(payload)
    })

    await client.connect('node-123')
    const socket = createdSockets[0]
    socket.open()
    await vi.waitFor(() => expect(nodeNames).toEqual(['worker-01']))

    socket.message({
      action: 'node:update_usage_data',
      data: { cpu_usage: 42 },
    })

    expect(mockGetNodeOverviewApi).toHaveBeenCalledWith('node-123')
    expect(usages).toEqual([{ cpu_usage: 42 }])
    expect('getSocket' in client).toBe(false)

    unsubscribeInit()
    unsubscribeUsage()
    client.disconnect()
  })

  it('keeps one active transport and ignores the previous node after switching', async () => {
    mockCreateNodeWsUrl.mockImplementation(async (nodeUuid: string) => (
      `ws://localhost:3001/ws/node/live/${nodeUuid}/?ticket=ticket`
    ))
    mockGetNodeOverviewApi.mockImplementation(async (nodeUuid: string) => ({
      data: { base_info: { node_uuid: nodeUuid, node_name: `name-${nodeUuid}`, node_online: true }, usage: null },
    }))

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
    await vi.waitFor(() => expect(nodeNames).toContain('name-node-b'))

    first.message({ action: 'init', data: { base_info: { node_name: 'stale-a' } } })
    expect(nodeNames).not.toContain('stale-a')

    client.disconnect()
  })

  it('connects directly to the Go gateway live WS endpoint via one-time ticket', async () => {
    mockCreateNodeWsUrl.mockResolvedValue(
      'ws://localhost:3001/ws/node/live/node-123/?ticket=live-ticket-xyz',
    )

    const client = new NodeControlClient()
    await client.connect('node-123')

    expect(mockCreateNodeWsUrl).toHaveBeenCalledWith('node-123', { kind: 'live' })
    expect(createdSockets).toHaveLength(1)
    expect(createdSockets[0].url).toBe(
      'ws://localhost:3001/ws/node/live/node-123/?ticket=live-ticket-xyz',
    )
  })
})
