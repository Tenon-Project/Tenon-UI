import { beforeEach,describe,expect,it,vi } from 'vitest'
import {createPinia,setActivePinia} from 'pinia'
import {useAgentStore} from '@/views/agent/composables/useAgentStore'
import type {AgentApiClient,AgentMessageDto} from '@/views/agent/types/api'
import {uiReceipt} from '@/views/agent/testing/formFixtures'
import {useUserStore} from '@/store/userInfo'

/** 生成有稳定序号和内容的实际消息 DTO。 */
function messages(count:number):AgentMessageDto[] {return Array.from({length:count},(_,index)=>({id:String(index+1),seq:index+1,role:'user',content:'消息 '+(index+1),created_at:new Date(1794499200000+index*1000).toISOString()}))}
/** 以游标模拟分页服务，保留请求参数供断言。 */
function apiFor(rows:AgentMessageDto[]) {
  const listMessages=vi.fn(async(_id:string,options:{limit?:number;beforeSeq?:number}={})=>{
    const eligible=rows.filter((item)=>!options.beforeSeq || item.seq!<options.beforeSeq)
    const page=eligible.slice(-(options.limit || 100))
    return {list:page,has_more:eligible.length>page.length,before_seq:page[0]?.seq,latest_event_sequence:rows.at(-1)?.seq || 0}
  })
  const getSession=vi.fn(async(id:string)=>({id,title:'更早会话',mode:'build' as const}))
  return {api:{listMessages,getSession} as unknown as AgentApiClient,listMessages,getSession}
}
beforeEach(()=>setActivePinia(createPinia()))
describe('完整历史与跨页会话',()=>{
  it('来源位于未加载旧页时，经服务端核验补入唯一回答，旧快照不覆盖撤销版本',()=>{
    const store=useAgentStore()
    store.activeSessionId='1'
    const ref={run_id:'1',tool_call_id:'ui-call-1'}
    const state={request_ids:[],questions:[],ui_calls:[ref],valid_ui_calls:[ref],ui_responses:[uiReceipt()],ui_revisions:[{...ref,version:1}]}
    store.restoreFormState('1',state)
    store.restoreFormState('1',state)
    expect(store.activeEvents.filter((item)=>item.eventId==='message:2')).toHaveLength(1)
    store.applyWsMessage('1','chat:truncated',{from_seq:2,ui_revisions:[{...ref,version:2}]})
    store.restoreFormState('1',state)
    expect(store.activeEvents.some((item)=>item.eventId==='message:2')).toBe(false)
  })
  it('切换账号清除历史和回执，旧账号迟到结果不能重新写入',async()=>{
    const user=useUserStore()
    user.id=1
    const {api,listMessages}=apiFor(messages(250))
    const store=useAgentStore()
    store.sessions=[{id:'s',title:'私人会话'}]
    await store.selectSession(api,'s')
    let finish:(value:Awaited<ReturnType<typeof listMessages>>)=>void=()=>{}
    listMessages.mockImplementationOnce(()=>new Promise((resolve)=>{finish=resolve}))
    const loading=store.loadMessages(api,'s')
    user.id=2
    expect(store.activeSessionId).toBeNull()
    expect(store.sessions).toEqual([])
    expect(store.eventsBySession).toEqual({})
    finish({list:messages(1),has_more:false,before_seq:1,latest_event_sequence:1})
    await loading
    expect(store.eventsBySession).toEqual({})
  })
  it('截断已提交回答时清除保留来源上的旧回执',()=>{
    const store=useAgentStore()
    store.activeSessionId='1'
    store.eventsBySession={'1':[{kind:'tool_call',eventId:'tool:ui-call-1',toolCallId:'ui-call-1',toolName:'present_ui',sessionId:'1',runId:'1',messageSequence:1,timestamp:'2026-11-13T00:00:00Z',status:'completed',args:{}}]}
    store.confirmUiResponse('1',uiReceipt())
    expect(store.activeEvents.find((item)=>item.kind==='tool_call')).toHaveProperty('uiResponse')
    store.applyWsMessage('1','chat:truncated',{from_seq:2,ui_revisions:[{run_id:'1',tool_call_id:'ui-call-1',version:2}]})
    const retained=store.activeEvents.find((item)=>item.kind==='tool_call')
    expect(retained?.kind==='tool_call' && retained.uiResponse).toBeUndefined()
    expect(store.activeEvents.some((item)=>item.eventId==='message:2')).toBe(false)
    store.confirmUiResponse('1',uiReceipt())
    expect(store.activeEvents.some((item)=>item.eventId==='message:2')).toBe(false)
    expect(store.activeEvents.find((item)=>item.kind==='tool_call')).toHaveProperty('uiVersion',2)
  })
  it('更早的数据已被清理时空页终止翻页',async()=>{
    const {api,listMessages}=apiFor(messages(220))
    const store=useAgentStore()
    store.sessions=[{id:'s',title:'会话'}]
    await store.selectSession(api,'s')
    listMessages.mockResolvedValueOnce({list:[],has_more:false,before_seq:undefined,latest_event_sequence:220})
    await store.loadEarlierMessages(api,'s')
    expect(store.activeHistory.hasMore).toBe(false)
    await store.loadEarlierMessages(api,'s')
    expect(listMessages).toHaveBeenCalledTimes(2)
  })
  it('完整加载超过单页上限的历史，刷新保留旧页且不回退水位',async()=>{
    const {api,listMessages}=apiFor(messages(250))
    const store=useAgentStore()
    store.sessions=[{id:'s',title:'会话'}]
    await store.selectSession(api,'s')
    expect(store.activeEvents.filter((item)=>item.kind === 'user_message')).toHaveLength(100)
    await store.loadEarlierMessages(api,'s')
    await store.loadEarlierMessages(api,'s')
    expect(store.activeEvents.filter((item)=>item.kind === 'user_message')).toHaveLength(250)
    expect(store.activeHistory.hasMore).toBe(false)
    expect(store.lastSequence('s')).toBe(250)
    expect(listMessages.mock.calls.map((call)=>call[1]?.beforeSeq)).toEqual([undefined,151,51])
    await store.loadMessages(api,'s')
    expect(store.activeEvents.filter((item)=>item.kind === 'user_message')).toHaveLength(250)
  })
  it('旧页读取失败可重试，不丢当前消息、不重复请求',async()=>{
    const {api,listMessages}=apiFor(messages(220))
    const store=useAgentStore()
    store.sessions=[{id:'s',title:'会话'}]
    await store.selectSession(api,'s')
    listMessages.mockRejectedValueOnce(new Error('offline'))
    const first=store.loadEarlierMessages(api,'s')
    const duplicate=store.loadEarlierMessages(api,'s')
    await Promise.all([first,duplicate])
    expect(listMessages).toHaveBeenCalledTimes(2)
    expect(store.activeEvents).toHaveLength(100)
    expect(store.activeHistory.failed).toBe(true)
    await store.loadEarlierMessages(api,'s')
    expect(store.activeEvents).toHaveLength(200)
    expect(store.activeHistory.failed).toBe(false)
  })
  it('搜索命中未在首屏列表的会话时先恢复真实详情，失败不切换',async()=>{
    const {api,getSession}=apiFor(messages(1))
    const store=useAgentStore()
    await store.selectSession(api,'older')
    expect(getSession).toHaveBeenCalledWith('older')
    expect(store.activeSession?.title).toBe('更早会话')
    getSession.mockRejectedValueOnce(new Error('not found'))
    await expect(store.selectSession(api,'foreign')).rejects.toThrow()
    expect(store.activeSessionId).toBe('older')
  })
  it('刷新期间新增超过一页后仍能补齐中间缺口，不重复读取已覆盖区间',async()=>{
    const rows=messages(250)
    const {api,listMessages}=apiFor(rows)
    const store=useAgentStore()
    store.sessions=[{id:'s',title:'会话'}]
    await store.selectSession(api,'s')
    await store.loadEarlierMessages(api,'s')
    rows.push(...messages(400).slice(250))
    await store.loadMessages(api,'s')
    expect(store.activeHistory.beforeSeq).toBe(301)
    await store.loadEarlierMessages(api,'s')
    expect(store.activeHistory.beforeSeq).toBe(51)
    await store.loadEarlierMessages(api,'s')
    expect(store.activeEvents.filter((item)=>item.kind === 'user_message')).toHaveLength(400)
    expect(new Set(store.activeEvents.map((item)=>item.eventId)).size).toBe(400)
    expect(listMessages.mock.calls.map((call)=>call[1]?.beforeSeq)).toEqual([undefined,151,undefined,301,51])
  })
})
