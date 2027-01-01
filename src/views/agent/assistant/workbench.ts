import type { AgentEvent, FileChangeItem, ToolCallEvent } from '@/views/agent/types/events'
import type { WorkspaceFile } from '@/views/agent/types/api'
import { extractTodos } from '@/views/agent/services/composerInsights'
import type {WorkflowPlan} from '@/views/agent/types/workflow'

export interface WorkbenchSource { id:string; name:string; size:number; removable:boolean }
export interface WorkbenchSubagent { id:string; task:string; status:string; result:string }

/** 从当前会话的已授权事件归集变更、计划、子智能体和来源。 */
export function buildWorkbench(events:readonly AgentEvent[], files:readonly WorkspaceFile[],plan?:WorkflowPlan) {
  const changes=new Map<string,FileChangeItem>()
  const sources=new Map<string,WorkbenchSource>()
  const agents=new Map<string,WorkbenchSubagent>()
  let todos:ReturnType<typeof extractTodos>=[]
  let structured=plan
  for(const event of events) {
    if(event.kind === 'file_change') for(const change of event.changes) changes.set(change.path,change)
    if(event.kind === 'assistant_text') {
      const parsed=extractTodos(event.content,Infinity)
      if(parsed.length) todos=parsed
    }
    if(event.kind === 'user_message') for(const item of event.attachments) sources.set(item.artifact_id,{id:item.artifact_id,name:item.name,size:item.size,removable:false})
    if(event.kind === 'artifact') sources.set(event.artifactId,{id:event.artifactId,name:event.fileName,size:event.sizeBytes,removable:false})
    if(event.kind === 'tool_call') {
      collectSubagents(event,agents)
      let result=event.result
      for(let depth=0;depth<3 && isRecord(result) && isRecord(result.result);depth++) result=result.result
      if(['update_plan','read_plan'].includes(event.toolName) && isRecord(result) && Number.isSafeInteger(result.version) && Array.isArray(result.plan) && result.plan.every((item)=>isRecord(item) && typeof item.step==='string' && ['pending','in_progress','completed','blocked','cancelled'].includes(String(item.status))) && Number(result.version)>=(structured?.version || 0)) structured=result as unknown as WorkflowPlan
    }
  }
  if(structured && structured.version>0) todos=structured.plan.map((item)=>({text:item.step,done:item.status==='completed',status:item.status,
    ...(typeof item.id==='string' ? {id:item.id}:{}),
    ...(Array.isArray(item.depends_on) ? {dependencies:item.depends_on.filter(id=>typeof id==='string')}:{}),
    ...(Array.isArray(item.artifacts) ? {artifacts:item.artifacts.filter(path=>typeof path==='string')}:{}),
  }))
  for(const file of files) sources.set(file.artifact_id,{id:file.artifact_id,name:file.name,size:file.size_bytes,removable:true})
  const changed=[...changes.values()].filter((item)=>item.path)
  return {changes:changed,sources:[...sources.values()],agents:[...agents.values()],todos,explanation:structured?.explanation || '',total:todos.filter((item)=>item.status!=='cancelled').length,completed:todos.filter((item)=>item.done).length,
    additions:changed.reduce((sum,item)=>sum+Math.max(0,item.additions || 0),0),deletions:changed.reduce((sum,item)=>sum+Math.max(0,item.deletions || 0),0)}
}

/** 仅解析宿主子智能体工具的结构化回执。 */
function collectSubagents(event:ToolCallEvent,agents:Map<string,WorkbenchSubagent>):void {
  if(!['spawn_subagent','wait_subagent','list_subagents','interrupt_subagent'].includes(event.toolName)) return
  let result=event.result
  for(let depth=0;depth<3 && isRecord(result) && !('subagent_id' in result) && !('list' in result) && isRecord(result.result);depth++) result=result.result
  if(!isRecord(result)) return
  const entries=event.toolName === 'list_subagents' && Array.isArray(result.list) ? result.list : [result]
  for(const entry of entries) {
    if(!isRecord(entry) || !['number','string'].includes(typeof entry.subagent_id)) continue
    const id=String(entry.subagent_id)
    const previous=agents.get(id)
    const status=typeof entry.status === 'string' ? entry.status : previous?.status || ''
    const task=typeof entry.task === 'string' ? entry.task : event.toolName === 'spawn_subagent' && typeof event.args.task === 'string' ? event.args.task : previous?.task || ''
    const output=typeof entry.result === 'string' ? entry.result : typeof entry.error === 'string' ? entry.error : previous?.result || ''
    agents.set(id,{id,task,status,result:output})
  }
}

/** 收窄工具回执对象，忽略数组和空值。 */
function isRecord(value:unknown):value is Record<string,unknown> {return Boolean(value) && typeof value === 'object' && !Array.isArray(value)}
