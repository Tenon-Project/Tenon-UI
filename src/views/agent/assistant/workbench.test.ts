import { describe,expect,it } from 'vitest'
import { buildWorkbench } from '@/views/agent/assistant/workbench'
import type { AgentEvent,ToolCallEvent } from '@/views/agent/types/events'

const base={sessionId:'session',timestamp:'2026-11-11T10:00:00Z'}
/** 构建包含实际工具回执的子智能体事件。 */
function tool(name:string,result:unknown,args:Record<string,unknown>={}):ToolCallEvent {return {...base,kind:'tool_call',eventId:name,toolCallId:name,toolName:name,args,result,status:'completed'}}
describe('Assistant workbench',()=>{
  it('按最新文件快照计数，保留差异并合并来源归属',()=>{
    const events:AgentEvent[]=[
      {...base,kind:'file_change',eventId:'change-1',changes:[{path:'src/main.ts',changeType:'modified',additions:7,deletions:2,diff:'-old\n+new'}],summary:{added:0,removed:0,modified:1}},
      {...base,kind:'file_change',eventId:'change-2',changes:[{path:'src/main.ts',changeType:'modified',additions:3,deletions:1,diff:'-before\n+after'}],summary:{added:0,removed:0,modified:1}},
      {...base,kind:'user_message',eventId:'user',content:'检查文件',attachments:[{artifact_id:'file',name:'report.txt',mime_type:'text/plain',size:12}]},
    ]
    const data=buildWorkbench(events,[{artifact_id:'file',name:'report.txt',size_bytes:12}])
    expect(data.changes).toHaveLength(1)
    expect(data.additions).toBe(3)
    expect(data.deletions).toBe(1)
    expect(data.changes[0]?.diff).toContain('+after')
    expect(data.sources).toEqual([{id:'file',name:'report.txt',size:12,removable:true}])
  })
  it('合并同一子智能体的后续回执，只消费受支持工具',()=>{
    const data=buildWorkbench([
      tool('spawn_subagent',{subagent_id:1,status:'running'},{task:'核对发布配置'}),
      tool('wait_subagent',{subagent_id:1,status:'completed',result:'检查完成'}),
      tool('unrelated',{subagent_id:2,status:'completed'}),
      tool('list_subagents',{list:[null,{subagent_id:3,status:'failed',task:'检查节点',error:'节点离线'}]}),
    ],[])
    expect(data.agents).toEqual([{id:'1',task:'核对发布配置',status:'completed',result:'检查完成'},{id:'3',task:'检查节点',status:'failed',result:'节点离线'}])
  })
  it('以最新清单更新计划，不从普通文本捏造进度',()=>{
    const events:AgentEvent[]=[{...base,kind:'assistant_text',eventId:'plan',content:'- [x] 检查节点\n- [ ] 检查配置',done:true,isStreaming:false},{...base,kind:'assistant_text',eventId:'answer',content:'节点正常',done:true,isStreaming:false}]
    expect(buildWorkbench(events,[]).completed).toBe(1)
    expect(buildWorkbench(events,[]).todos).toHaveLength(2)
    expect(buildWorkbench([],[])).toMatchObject({changes:[],agents:[],sources:[],todos:[],additions:0,deletions:0})
  })
  it('完整计算长计划，不把前十二项完成误报为全部完成',()=>{
    const content=Array.from({length:20},(_,index)=>'- ['+(index<12 ? 'x' : ' ')+'] 步骤 '+index).join('\n')
    const data=buildWorkbench([{...base,kind:'assistant_text',eventId:'plan',content,done:true,isStreaming:false}],[])
    expect(data.todos).toHaveLength(20)
    expect(data.completed).toBe(12)
  })
})
