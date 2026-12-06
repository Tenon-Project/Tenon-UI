import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PluginStreamClient, type StreamTicket } from '@/shared/realtime/PluginStreamClient'

class Transport extends EventTarget {
  static instances: Transport[] = []
  closed = false
  constructor(readonly url: string) { super(); Transport.instances.push(this) }
  close(): void { this.closed = true }
}
const clients: PluginStreamClient[] = []
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const ticket = (name: string): StreamTicket => ({ url: `/streams/sample/${name}`, expires_at: 1 })
beforeEach(() => {
  vi.useFakeTimers()
  Transport.instances = []
  vi.stubGlobal('EventSource', Transport)
  vi.stubGlobal('WebSocket', Transport)
})
afterEach(() => { clients.splice(0).forEach(client => client.close()); vi.useRealTimers(); vi.unstubAllGlobals() })
describe.each(['sse', 'ws'] as const)('流订阅生命周期 %s', transport => {
  it('关闭期间到达的票据不能重新打开连接', async () => {
    const pending = deferred<StreamTicket>()
    const client = new PluginStreamClient('sample', 'stream', { transport, fetchTicket: () => pending.promise })
    clients.push(client)
    const work = client.connect()
    client.close()
    pending.resolve(ticket('old'))
    await work
    await vi.runAllTimersAsync()
    expect(Transport.instances).toHaveLength(0)
    expect(client.currentStatus).toBe('closed')
  })
  it('重新连接后迟到的旧票据不能替换新传输', async () => {
    const pending = deferred<StreamTicket>()
    const fetchTicket = vi.fn().mockImplementationOnce(() => pending.promise).mockResolvedValueOnce(ticket('new'))
    const client = new PluginStreamClient('sample', 'stream', { transport, fetchTicket })
    clients.push(client)
    const old = client.connect()
    await client.connect()
    pending.resolve(ticket('old'))
    await old
    expect(Transport.instances).toHaveLength(1)
    expect(Transport.instances[0]!.url).toContain('/new')
    expect(Transport.instances[0]!.closed).toBe(false)
  })
  it('旧传输迟到的事件不能写入数据或触发重连', async () => {
    const fetchTicket = vi.fn().mockResolvedValue(ticket('current'))
    const client = new PluginStreamClient('sample', 'stream', { transport, fetchTicket })
    clients.push(client)
    const receive = vi.fn()
    client.onEvent(receive)
    await client.connect()
    const old = Transport.instances[0]!
    await client.connect()
    expect(old.closed).toBe(true)
    old.dispatchEvent(new Event('open'))
    old.dispatchEvent(new Event('error'))
    old.dispatchEvent(new Event('close'))
    const event = new MessageEvent('message', { data: JSON.stringify({ stream_id: 'stream', seq: 1, event_type: 'sample', data: { text: 'current' } }) })
    old.dispatchEvent(event)
    expect(receive).not.toHaveBeenCalled()
    expect(client.currentStatus).toBe('connecting')
    await vi.runAllTimersAsync()
    expect(fetchTicket).toHaveBeenCalledTimes(2)
    Transport.instances[1]!.dispatchEvent(event)
    expect(receive).toHaveBeenCalledTimes(1)
  })
})
