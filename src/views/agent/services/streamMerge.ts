import type { AssistantTextEvent, AssistantThinkingEvent } from '../types/events.ts'

export function appendWithoutDuplicate(existing: string, incoming: string) {
  if (!incoming) return existing
  if (!existing) return incoming
  if (incoming.startsWith(existing)) return incoming
  if (existing.endsWith(incoming)) return existing
  const maxOverlap = Math.min(existing.length, incoming.length)
  for (let size = maxOverlap; size > 0; size -= 1) {
    if (existing.endsWith(incoming.slice(0, size))) {
      return `${existing}${incoming.slice(size)}`
    }
  }
  return `${existing}${incoming}`
}

function shouldIgnoreOlderFrame(previousSequence = 0, incomingSequence = 0) {
  return incomingSequence > 0 && previousSequence > 0 && incomingSequence < previousSequence
}

function isRepeatedFrame(previousSequence = 0, incomingSequence = 0, incomingContent = '') {
  return incomingSequence > 0 && previousSequence > 0 && incomingSequence === previousSequence && Boolean(incomingContent)
}

function anchorTimestamp(previous?: AssistantTextEvent | AssistantThinkingEvent, incoming?: AssistantTextEvent | AssistantThinkingEvent): string | undefined {
  if (!previous) return incoming?.timestamp
  const previousTime = new Date(previous.timestamp).getTime()
  const incomingTime = new Date(incoming?.timestamp || previous.timestamp).getTime()
  if (!Number.isFinite(previousTime)) return previous.timestamp
  if (!Number.isFinite(incomingTime)) return previous.timestamp
  return new Date(Math.min(previousTime, incomingTime)).toISOString()
}

export function mergeAssistantTextEvent(previous: AssistantTextEvent | undefined, event: AssistantTextEvent): AssistantTextEvent {
  if (!previous || event.append === false) {
    // 收尾快照（append=false）整段替换内容，但**保留更早的时间戳**：
    // 正文段要锚定在它开始流式的时间，否则终态会把段推到工具卡之后。
    return { ...event, timestamp: anchorTimestamp(previous, event) || event.timestamp }
  }
  const previousSeq = previous.sequence || 0
  const incomingSeq = event.sequence || 0
  if (shouldIgnoreOlderFrame(previousSeq, incomingSeq)) return previous
  return {
    ...event,
    timestamp: anchorTimestamp(previous, event) || event.timestamp,
    content: isRepeatedFrame(previousSeq, incomingSeq, event.content)
      ? previous.content
      : appendWithoutDuplicate(previous.content, event.content),
    sequence: event.sequence || previous.sequence,
  }
}

export function mergeAssistantThinkingEvent(previous: AssistantThinkingEvent | undefined, event: AssistantThinkingEvent): AssistantThinkingEvent {
  if (!previous || event.append === false) {
    return { ...event, timestamp: anchorTimestamp(previous, event) || event.timestamp }
  }
  const previousSeq = previous.sequence || 0
  const incomingSeq = event.sequence || 0
  if (shouldIgnoreOlderFrame(previousSeq, incomingSeq)) return previous
  return {
    ...event,
    timestamp: anchorTimestamp(previous, event) || event.timestamp,
    content: isRepeatedFrame(previousSeq, incomingSeq, event.content)
      ? previous.content
      : appendWithoutDuplicate(previous.content, event.content),
    sequence: event.sequence || previous.sequence,
  }
}
