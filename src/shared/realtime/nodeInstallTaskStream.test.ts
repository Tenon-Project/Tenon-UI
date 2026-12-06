import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  NODE_INSTALL_TASK_STREAM_EVENT,
  NODE_INSTALL_TASK_STREAM_PATH,
  createNodeInstallTaskStreamClient,
  type NodeInstallTaskChangedEvent,
} from './nodeInstallTaskStream'

const mocks = vi.hoisted(() => ({
  createWsTicketApi: vi.fn(),
}))

vi.mock('@/shared/api/auth', () => ({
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

  emit(type: string, data = '') {
    this.dispatchEvent(new MessageEvent(type, { data }))
  }
}

describe('node install task SSE client', () => {
  const originalEventSource = globalThis.EventSource
  const originalLocation = globalThis.window?.location

  beforeEach(() => {
    vi.useFakeTimers()
    FakeEventSource.instances = []
    mocks.createWsTicketApi.mockReset()
    mocks.createWsTicketApi
      .mockResolvedValueOnce({ data: { ticket: 'install-ticket-1', expires: 30 } })
      .mockResolvedValueOnce({ data: { ticket: 'install-ticket-2', expires: 30 } })
    globalThis.EventSource = FakeEventSource as unknown as typeof EventSource
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { protocol: 'http:', origin: 'http://localhost', host: 'localhost' } as Location,
        writable: true,
      })
    }
  })

  afterEach(() => {
    globalThis.EventSource = originalEventSource
    if (typeof window !== 'undefined' && originalLocation) {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
        writable: true,
      })
    }
    vi.useRealTimers()
  })

  it('opens the ticketed SSE endpoint and forwards task events', async () => {
    const client = createNodeInstallTaskStreamClient()
    const handler = vi.fn<(event: NodeInstallTaskChangedEvent) => void>()
    client.onEvent(handler)

    await client.connect()
    await vi.runAllTimersAsync()

    expect(mocks.createWsTicketApi).toHaveBeenCalledWith({
      purpose: 'node_install_tasks',
      path: NODE_INSTALL_TASK_STREAM_PATH,
    })
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.instances[0].url).toBe(
      'http://localhost/api/nodes/installs/streams/tasks/sse?ws_ticket=install-ticket-1',
    )

    FakeEventSource.instances[0].emit(NODE_INSTALL_TASK_STREAM_EVENT, JSON.stringify({
      task_id: 'task-1',
      status: 2,
      step: 'prepare',
    }))

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith({
      task_id: 'task-1',
      status: 2,
      step: 'prepare',
    })
    expect(client.currentStatus).toBe('connecting')

    FakeEventSource.instances[0].emit('open')
    expect(client.currentStatus).toBe('open')

    client.close()
    expect(client.currentStatus).toBe('closed')
  })

  it('reconnects with a fresh ticket after transport error', async () => {
    const client = createNodeInstallTaskStreamClient({
      reconnectBaseDelayMs: 100,
      reconnectMaxDelayMs: 200,
    })

    await client.connect()
    await vi.runAllTimersAsync()

    expect(FakeEventSource.instances).toHaveLength(1)
    FakeEventSource.instances[0].emit('error')

    await vi.advanceTimersByTimeAsync(100)

    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.instances[1].url).toContain('ws_ticket=install-ticket-2')
  })
})
