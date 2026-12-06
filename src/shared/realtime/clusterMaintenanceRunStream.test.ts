import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ createWsTicketApi: vi.fn() }))
vi.mock('@/shared/api/auth', () => api)

import { ClusterMaintenanceRunStreamClient, __testing__ } from './clusterMaintenanceRunStream'

class FakeEventSource {
  static instances: FakeEventSource[] = []
  readonly listeners = new Map<string, EventListener>()
  closed = false
  constructor(readonly url: string) { FakeEventSource.instances.push(this) }
  addEventListener(type: string, callback: EventListener) { this.listeners.set(type, callback) }
  close() { this.closed = true }
  emit(type: string, data = '') { this.listeners.get(type)?.({ data } as MessageEvent<string>) }
}

describe('ClusterMaintenanceRunStreamClient', () => {
  afterEach(() => { FakeEventSource.instances = []; vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('binds tickets and events to a single cluster maintenance run', async () => {
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('window', { location: { origin: 'http://localhost' } })
    api.createWsTicketApi.mockResolvedValue({ data: { data: { ticket: 'run-ticket', expires: 60 } } })
    const received: unknown[] = []
    const client = new ClusterMaintenanceRunStreamClient('11111111-1111-4111-8111-111111111111')
    client.onEvent(event => received.push(event))
    await client.connect()
    expect(api.createWsTicketApi).toHaveBeenCalledWith(expect.objectContaining({
      session_id: '11111111-1111-4111-8111-111111111111',
      path: '/api/cluster-maintenance-runs/11111111-1111-4111-8111-111111111111/stream/sse',
    }))
    const source = FakeEventSource.instances[0]
    source.emit('cluster.maintenance.run.changed', JSON.stringify({ run_id: 'other', status: 'paused', phase: 'health_failed' }))
    source.emit('cluster.maintenance.run.changed', JSON.stringify({ run_id: '11111111-1111-4111-8111-111111111111', status: 'paused', phase: 'health_failed', _sse_event_id: 'one' }))
    source.emit('message', JSON.stringify({ run_id: '11111111-1111-4111-8111-111111111111', status: 'paused', phase: 'health_failed', _sse_event_id: 'one' }))
    expect(received).toHaveLength(1)
    client.close()
    expect(source.closed).toBe(true)
  })

  it('rejects malformed events and creates the exact bound path', () => {
    expect(__testing__.pathFor('run-a')).toBe('/api/cluster-maintenance-runs/run-a/stream/sse')
    expect(__testing__.parseEvent('{"run_id":"one","status":"active","phase":3}', 'one')).toBeNull()
  })
})
