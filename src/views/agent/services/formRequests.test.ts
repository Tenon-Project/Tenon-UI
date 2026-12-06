import {afterEach,describe,expect,it,vi} from 'vitest'
import {createFormRequests} from '@/views/agent/services/formRequests'
import {questionReceipt,uiReceipt} from '@/views/agent/testing/formFixtures'

afterEach(()=>vi.useRealTimers())
describe('表单提交通道',()=>{
  it('发送成功不算提交完成，只接受匹配请求的服务端确认',async()=>{
    const send=vi.fn((_data:Record<string,unknown>)=>true)
    const client=createFormRequests(send,()=> '提交失败')
    const done=vi.fn()
    const request=client.submitUi({run_id:'1',tool_call_id:'ui-call-1',element_id:'form',event:'submit',values:{name:'test'}}).then(done)
    const id=send.mock.calls[0]?.[0]?.client_request_id
    client.accept({client_request_id:'other',ok:true,receipt:uiReceipt()})
    await Promise.resolve()
    expect(done).not.toHaveBeenCalled()
    client.accept({client_request_id:id,ok:true,receipt:uiReceipt()})
    await request
    expect(done).toHaveBeenCalledWith(uiReceipt())
  })
  it('后端拒绝、连接断开和超时均返回可重试错误',async()=>{
    vi.useFakeTimers()
    const send=vi.fn((_data:Record<string,unknown>)=>true)
    const client=createFormRequests(send,()=> '连接中断',20)
    const rejected=client.answerQuestion('q',{q1:'answer'})
    const first=expect(rejected).rejects.toThrow('已回答')
    client.accept({client_request_id:send.mock.calls[0]?.[0]?.client_request_id,ok:false,error:'已回答'})
    await first
    const closed=client.answerQuestion('q',{q1:'answer'})
    const second=expect(closed).rejects.toThrow('连接中断')
    client.close();await second
    const timed=client.answerQuestion('q',{q1:'answer'})
    const third=expect(timed).rejects.toThrow('连接中断')
    await vi.advanceTimersByTimeAsync(20);await third
    const confirmed=client.answerQuestion('q',{q1:'answer'})
    client.accept({client_request_id:send.mock.calls.at(-1)?.[0]?.client_request_id,ok:true,receipt:questionReceipt('q',{q1:'answer'})})
    await expect(confirmed).resolves.toMatchObject({request_id:'q',answered:true})
  })
})
