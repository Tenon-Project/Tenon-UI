import type { ThreadMessageLike } from '@assistant-ui/core'
import type { AgentEvent } from '@/views/agent/types/events'

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
type MessagePart=Exclude<ThreadMessageLike['content'],string>[number]
const parts=new WeakMap<AgentEvent,MessagePart>()
const users=new WeakMap<AgentEvent,ThreadMessageLike>()

/** 将已解包的事件字段投影为运行时接受的 JSON 值。 */
function jsonValue(value: unknown): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (Array.isArray(value)) return value.map(jsonValue)
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, jsonValue(item)]))
  return null
}

/** 保留工具参数的对象结构。 */
function jsonArgs(value: Record<string, unknown>): { [key: string]: JsonValue } {
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, jsonValue(item)]))
}

/** 将持久化事件投影为稳定的 assistant-ui 消息，保留工具调用与用户边界。 */
export function toAssistantMessages(events: readonly AgentEvent[], running: boolean): ThreadMessageLike[] {
  const messages: ThreadMessageLike[] = []
  const questions=new Set(events.flatMap((event)=>event.kind === 'tool_call' && event.toolCallId.startsWith('question:') ? [String(event.args.request_id || '')] : []))
  let assistant: { id: string; role: 'assistant'; content: Array<Exclude<ThreadMessageLike['content'], string>[number]>; createdAt: Date; status: { type: 'complete'; reason: 'stop' } | { type: 'running' } | {type:'incomplete';reason:'error';error:{message:string;retryable:boolean}} } | undefined
  for (const event of events) {
    if (event.kind === 'user_message') {
      assistant = undefined
      const cached=users.get(event)
      const message:ThreadMessageLike=cached || {
        id: event.eventId,
        role: 'user',
        content: [{ type: 'text', text: event.content }],
        createdAt: new Date(event.timestamp),
        attachments: event.attachments.map((item) => ({
          id: item.artifact_id, type: 'file', name: item.name,
          contentType: item.mime_type, content: [], status: { type: 'complete' },
        })),
      }
      if(!cached) users.set(event,message)
      messages.push(message)
      continue
    }
    if (event.kind === 'connection' || event.kind === 'assistant_status') continue
    if (!assistant) {
      assistant = { id: event.runId ? 'assistant:'+event.sessionId+':'+event.runId : event.eventId, role: 'assistant', content: [], createdAt: new Date(event.timestamp), status: { type: 'complete', reason: 'stop' } }
      messages.push(assistant)
    }
    if (event.kind === 'assistant_text' || event.kind === 'assistant_thinking') {
      if(event.kind === 'assistant_text' && assistant.status.type === 'incomplete' && assistant.status.error.message.trim() === event.content.trim()) continue
      const part=parts.get(event) || { type: event.kind === 'assistant_text' ? 'text' as const : 'reasoning' as const, text: event.content }
      parts.set(event,part)
      assistant.content.push(part)
    } else if (event.kind === 'tool_call') {
      if(event.toolName === 'ask_user' && !event.toolCallId.startsWith('question:')) {
        let result=event.result
        for(let index=0;index<3 && result && typeof result === 'object' && 'result' in result;index++) result=(result as Record<string,unknown>).result
        if(result && typeof result === 'object' && 'request_id' in result && questions.has(String(result.request_id))) continue
      }
      const part=parts.get(event) || { type: 'tool-call' as const, toolCallId: event.toolCallId, toolName: event.toolName,
        args: jsonArgs(event.args), argsText: JSON.stringify(event.args),
        ...(event.result !== undefined ? { result: event.result } : {}),
        ...(event.error ? { result: { error: event.error }, isError: true } : {}),
      }
      parts.set(event,part)
      assistant.content.push(part)
    } else if (event.kind === 'approval_request') {
      if (!assistant.content.some((part) => part.type === 'tool-call' && part.toolCallId === event.toolCallId)) {
        assistant.content.push({ type: 'tool-call', toolCallId: event.toolCallId, toolName: event.toolName, args: jsonArgs(event.args), argsText: JSON.stringify(event.args) })
      }
    } else if (event.kind === 'error') {
      assistant.content=assistant.content.filter((part)=>part.type !== 'text' || part.text.trim() !== event.message.trim())
      assistant.status={type:'incomplete',reason:'error',error:{message:event.message,retryable:event.retryable}}
    } else if (event.kind === 'artifact' || event.kind === 'file_change') {
      assistant.content.push({ type: 'tool-call', toolCallId: event.eventId, toolName: event.kind,
        args: {}, argsText: '{}', result: event,
      })
    }
  }
  if (running && assistant && assistant.status.type !== 'incomplete') {
    assistant.status = { type: 'running' }
  } else if (running && !assistant && messages.at(-1)?.role === 'user') {
    // 占位回答：用户已发送而本轮还没有任何模型事件时给出忙碌指示；
    // 真实事件到达后按 runId 建立分组，占位随之消失。
    messages.push({ id: 'assistant:pending', role: 'assistant', content: [], createdAt: new Date(), status: { type: 'running' } })
  }
  return messages
}

/** 保留未变化消息的身份，流式更新只使当前回答的作用域变化。 */
export function createMessageProjector() {
  let previous=new Map<string,ThreadMessageLike>()
  return (events:readonly AgentEvent[],running:boolean):ThreadMessageLike[]=>{
    const next=new Map<string,ThreadMessageLike>()
    const projected=toAssistantMessages(events,running).map((message)=>{
      const cached=message.id ? previous.get(message.id) : undefined
      const left=cached?.content
      const right=message.content
      const same=cached && cached.role === message.role && Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((part,index)=>part === right[index]) && JSON.stringify(cached.status) === JSON.stringify(message.status)
      const stable=same ? cached : message
      if(message.id) next.set(message.id,stable)
      return stable
    })
    previous=next
    return projected
  }
}
