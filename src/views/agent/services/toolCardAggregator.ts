import type { AgentEvent, ToolCallEvent } from '../types/events.ts'

export function isToolEvent(event: AgentEvent): event is ToolCallEvent {
  return event.kind === 'tool_call'
}

export function upsertAgentEvent(events: AgentEvent[], incoming: AgentEvent): AgentEvent[] {
  const index = events.findIndex((event) => event.eventId === incoming.eventId)
  if (index === -1) return [...events, incoming]
  const next = events.slice()
  next[index] = { ...next[index], ...incoming } as AgentEvent
  return next
}

export function mergeToolCallEvent(events: AgentEvent[], incoming: ToolCallEvent): AgentEvent[] {
  const index = events.findIndex((event) => isToolEvent(event) && event.toolCallId === incoming.toolCallId)
  if (index === -1) return [...events, incoming]
  const next = events.slice()
  const previous = next[index] as ToolCallEvent
  // 时间戳取**更早**的一方：卡片要锚定在工具被调用的时刻（started 事件
  // 的时间）。finished 与 run.completed 的批量补发如果用自己的时间戳覆盖，
  // 卡片会被推到时间线末尾——正是「工具信息为什么在最后」的旧表现。
  const previousTime = new Date(previous.timestamp).getTime()
  const incomingTime = new Date(incoming.timestamp).getTime()
  const anchorTime = Number.isFinite(previousTime) && Number.isFinite(incomingTime)
    ? new Date(Math.min(previousTime, incomingTime)).toISOString()
    : previous.timestamp
  next[index] = {
    ...previous,
    ...incoming,
    timestamp: anchorTime,
    args: Object.keys(incoming.args || {}).length ? incoming.args : previous.args,
    display: incoming.display || previous.display,
    result: incoming.result ?? previous.result,
    error: incoming.error ?? previous.error,
  }
  return next
}

export function aggregateToolCalls(events: AgentEvent[]): ToolCallEvent[] {
  return events.filter(isToolEvent)
}
