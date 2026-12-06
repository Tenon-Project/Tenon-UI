import { describe,expect,it } from 'vitest'
import { createMessageProjector,toAssistantMessages } from '@/views/agent/assistant/messageAdapter'
import type { AgentEvent } from '@/views/agent/types/events'

const base={sessionId:'session',timestamp:'2026-11-11T10:00:00Z'}
describe('assistant-ui message projection',()=>{
  it('失败作为消息状态投影，移除重复错误正文并保留有效的部分回复',()=>{
    const events:AgentEvent[]=[{...base,kind:'assistant_text',eventId:'part',runId:'failed',content:'已完成节点检查。',done:true,isStreaming:false},{...base,kind:'assistant_text',eventId:'error-text',runId:'failed',content:'status_code: 400, malformed_json',done:true,isStreaming:false},{...base,kind:'error',eventId:'error-1',runId:'failed',message:'status_code: 400, malformed_json',retryable:true},{...base,kind:'error',eventId:'error-2',runId:'failed',message:'status_code: 400, malformed_json',retryable:true}]
    const messages=toAssistantMessages(events,true)
    expect(messages).toHaveLength(1)
    expect(messages[0]?.content).toEqual([{type:'text',text:'已完成节点检查。'}])
    expect(messages[0]?.status).toEqual({type:'incomplete',reason:'error',error:{message:'status_code: 400, malformed_json',retryable:true}})
  })
  it('流式更新保留历史消息身份和当前回答ID',()=>{
    const project=createMessageProjector()
    const events:AgentEvent[]=[{...base,kind:'user_message',eventId:'user',content:'检查节点',attachments:[]},{...base,kind:'assistant_text',runId:'run',eventId:'answer',content:'检查中',done:false,isStreaming:true}]
    const before=project(events,true)
    const after=project([events[0]!,{...events[1]!,kind:'assistant_text',content:'检查完成',done:true,isStreaming:false}],false)
    expect(after[0]).toBe(before[0])
    expect(after[1]).not.toBe(before[1])
    expect(after[1]?.id).toBe(before[1]?.id)
    expect(after[1]?.content).toEqual([{type:'text',text:'检查完成'}])
  })
  it('工具返回更新只使所属消息失效，保留结构化数据',()=>{
    const project=createMessageProjector()
    const events:AgentEvent[]=[{...base,kind:'tool_call',eventId:'tool',toolCallId:'call',toolName:'node_list',args:{},status:'running'}]
    const first=project(events,true)
    expect(project(events,true)[0]).toBe(first[0])
    const completed=project([{...events[0]!,kind:'tool_call',toolCallId:'call',toolName:'node_list',args:{},status:'completed',result:{list:[{name:'节点A'}]}}],false)
    expect(completed[0]).not.toBe(first[0])
    expect(completed[0]?.content).toMatchObject([{toolCallId:'call',result:{list:[{name:'节点A'}]}}])
  })
  it('用户附件保留文件身份，制品和变更保留源事件关联',()=>{
    const events:AgentEvent[]=[{...base,kind:'user_message',eventId:'user',content:'查看',attachments:[{artifact_id:'file',name:'report.txt',size:1,mime_type:'text/plain'}]},{...base,kind:'artifact',eventId:'artifact',artifactId:'file',fileName:'report.txt',mimeType:'text/plain',sizeBytes:1},{...base,kind:'file_change',eventId:'changes',changes:[{path:'a.ts',changeType:'modified',diff:'-a\n+b'}],summary:{added:0,removed:0,modified:1}}]
    const messages=toAssistantMessages(events,false)
    expect(messages[0]?.attachments?.[0]).toMatchObject({id:'file',name:'report.txt'})
    expect(messages[1]?.content).toMatchObject([{toolCallId:'artifact',result:{fileName:'report.txt'}},{toolCallId:'changes',result:{changes:[{path:'a.ts',diff:'-a\n+b'}]}}])
  })
  it('用户已发送而模型未产生事件时给出占位忙碌回答',()=>{
    const events:AgentEvent[]=[{...base,kind:'user_message',eventId:'user',content:'帮我看看',attachments:[]}]
    const pending=toAssistantMessages(events,true)
    expect(pending).toHaveLength(2)
    expect(pending[1]).toMatchObject({id:'assistant:pending',role:'assistant',content:[],status:{type:'running'}})
    expect(toAssistantMessages(events,false)).toHaveLength(1)
    const started=toAssistantMessages([{...base,kind:'assistant_text',runId:'run',eventId:'answer',content:'好的',done:false,isStreaming:true}],true)
    expect(started.some((message)=>message.id === 'assistant:pending')).toBe(false)
    expect(started[0]?.status).toEqual({type:'running'})
  })
})
