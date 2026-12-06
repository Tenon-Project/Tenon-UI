import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ createWsTicketApi: vi.fn() }))
vi.mock('@/shared/api/auth', () => api)

import { NodeSystemLogFollowStreamClient, __testing__ } from './nodeSystemLogFollowStream'

class FakeEventSource {
  static instances: FakeEventSource[] = []
  readonly listeners = new Map<string, EventListener>()
  closed = false
  constructor(readonly url: string) { FakeEventSource.instances.push(this) }
  addEventListener(type: string, callback: EventListener) { this.listeners.set(type, callback) }
  close() { this.closed = true }
  emit(type: string, data = '') { this.listeners.get(type)?.({ data } as MessageEvent<string>) }
}

describe('NodeSystemLogFollowStreamClient', () => {
  afterEach(() => {
    FakeEventSource.instances = []
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('binds ticket to the exact session and drops malformed or mismatched frames', async () => {
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('window', { location: { origin: 'http://localhost' } })
    api.createWsTicketApi.mockResolvedValue({ data: { data: { ticket: 'ticket-1', expires: 60 } } })
    const received: unknown[] = []
    const client = new NodeSystemLogFollowStreamClient({ followId: 'follow-1', path: '/api/nodes/system-logs/follows/follow-1/sse' })
    client.onEvent((event) => received.push(event))
    await client.connect()
    expect(api.createWsTicketApi).toHaveBeenCalledWith(expect.objectContaining({ session_id: 'follow-1' }))
    const source = FakeEventSource.instances[0]
    source.emit('node.system_log.follow', JSON.stringify({ follow_id: 'other', event: 'node.system_log.follow.entry', sequence: 1, entry: 'ignore' }))
    source.emit('node.system_log.follow', JSON.stringify({ follow_id: 'follow-1', event: 'node.system_log.follow.entry', sequence: 1, entry: 'allowed' }))
    expect(received).toEqual([expect.objectContaining({ entry: 'allowed' })])
    client.close()
    expect(source.closed).toBe(true)
  })

  it('validates event payload identity before dispatching it', () => {
    expect(__testing__.parseEvent('{"follow_id":"one","event":"node.system_log.follow.entry","sequence":1,"entry":"line"}', 'one')).not.toBeNull()
    expect(__testing__.parseEvent('{"follow_id":"one","event":"node.system_log.follow.entry","sequence":"1","entry":"line"}', 'one')).toBeNull()
  })
})
