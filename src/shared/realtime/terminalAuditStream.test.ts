import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TerminalAuditStream } from './terminalAuditStream'
const mocks=vi.hoisted(()=>({post:vi.fn(),getAccess:vi.fn(),getSessionId:vi.fn()}))
vi.mock('@/shared/auth/tokenStorage',()=>({tokenStorage:{getAccess:mocks.getAccess,getSessionId:mocks.getSessionId}}))
vi.mock('@/shared/api/http',()=>({default:{post:mocks.post}}))
class FakeSource extends EventTarget {
  static instances:FakeSource[]=[]
  closed=false
  onopen: (()=>void)|null=null
  onerror: (()=>void)|null=null
  constructor(readonly url:string){super();FakeSource.instances.push(this)}
  close(){this.closed=true}
  emit(event:string,payload:unknown){this.dispatchEvent(new MessageEvent(event,{data:JSON.stringify(payload)}))}
}
describe('terminal audit live client',()=>{
  beforeEach(()=>{
    vi.useFakeTimers()
    FakeSource.instances=[]
    vi.stubGlobal('EventSource',FakeSource)
    mocks.getAccess.mockReset().mockReturnValue(null)
    mocks.getSessionId.mockReset().mockReturnValue(null)
    mocks.post.mockReset().mockResolvedValue({data:{url:'/api/audit/terminal-records/live/sse?ws_ticket=short'}})
  })
  afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()})
  it('uses one-time tickets and resumes at actual complete line offset after disconnect',async()=>{
    let offset=0
    const error=vi.fn(), handler=vi.fn((event:string,payload:Record<string,unknown>)=>{if(event==='cast')offset=Number(payload.next_offset)})
    const client=new TerminalAuditStream(()=>({mode:'session',node_uuid:'node',session_uuid:'session',offset}),handler,error)
    client.start();await vi.advanceTimersByTimeAsync(0)
    const first=FakeSource.instances[0]
    expect(first.url).toContain('/api/audit/terminal-records/live/sse?ws_ticket=short')
    first.emit('cast',{offset:0,next_offset:82,lines:'actual'})
    first.onerror?.()
    expect(first.closed).toBe(true)
    await vi.advanceTimersByTimeAsync(500)
    expect(mocks.post.mock.calls[1][1]).toEqual({mode:'session',node_uuid:'node',session_uuid:'session',offset:82})
    first.emit('cast',{next_offset:99})
    expect(offset).toBe(82)
    const second=FakeSource.instances[1]
    second.emit('revoked',{})
    expect(second.closed).toBe(true)
    expect(handler).toHaveBeenLastCalledWith('revoked',{})
    await vi.advanceTimersByTimeAsync(60000)
    expect(FakeSource.instances).toHaveLength(2)
    expect(error).not.toHaveBeenCalled()
  })
  it('does not connect to ticket URL outside this origin',async()=>{
    mocks.post.mockResolvedValue({data:{url:'https://evil.invalid/api/audit/terminal-records/live/sse?ws_ticket=short'}})
    const client=new TerminalAuditStream(()=>({mode:'tree'}),vi.fn(),vi.fn())
    client.start();await vi.advanceTimersByTimeAsync(0)
    expect(FakeSource.instances).toHaveLength(0)
    client.stop()
  })
  it('clears authorization when ticket issuance is denied',async()=>{
    mocks.post.mockRejectedValue({response:{status:403}})
    const handler=vi.fn()
    const client=new TerminalAuditStream(()=>({mode:'tree'}),handler,vi.fn())
    client.start();await vi.advanceTimersByTimeAsync(0)
    expect(handler).toHaveBeenCalledWith('revoked',{})
    expect(FakeSource.instances).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(60000)
    expect(mocks.post).toHaveBeenCalledTimes(1)
  })
  it('clears the current stream and reauthorizes after actual access token rotation in the same login session',async()=>{
    mocks.getSessionId.mockReturnValue('same-login')
    mocks.getAccess.mockReturnValue('before')
    const handler=vi.fn()
    const client=new TerminalAuditStream(()=>({mode:'tree'}),handler,vi.fn())
    client.start();await vi.advanceTimersByTimeAsync(0)
    mocks.getAccess.mockReturnValue('renewed')
    FakeSource.instances[0].emit('revoked',{})
    expect(handler).toHaveBeenCalledWith('reauthorizing',{})
    await vi.advanceTimersByTimeAsync(500)
    expect(FakeSource.instances).toHaveLength(2)
    FakeSource.instances[1].emit('revoked',{})
    expect(handler).toHaveBeenLastCalledWith('revoked',{})
    client.stop()
  })

})
