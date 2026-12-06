import type { AgentQueuedMessage, AgentQueuedMessagePayload } from '../types/session.ts'

function clampIndex(index: number, length: number) {
  if (!Number.isFinite(index)) return length
  return Math.max(0, Math.min(length, Math.floor(index)))
}

export function enqueueQueuedMessage(
  queue: AgentQueuedMessage[],
  payload: AgentQueuedMessagePayload,
  id = `queue:${Date.now()}:${Math.random().toString(16).slice(2)}`,
): AgentQueuedMessage[] {
  const content = String(payload.content || '').trim()
  if (!content && !payload.attachments.length) return queue.slice()
  return [
    ...queue,
    {
      id,
      content,
      attachments: payload.attachments.map((item) => ({ ...item })),
      thinkingMode: payload.thinkingMode,
      createdAt: new Date().toISOString(),
    },
  ]
}

export function prependQueuedMessage(queue: AgentQueuedMessage[], item: AgentQueuedMessage): AgentQueuedMessage[] {
  return [{ ...item, attachments: item.attachments.map((attachment) => ({ ...attachment })) }, ...queue]
}

export function moveQueuedMessage(queue: AgentQueuedMessage[], id: string, targetIndex: number): AgentQueuedMessage[] {
  const fromIndex = queue.findIndex((item) => item.id === id)
  if (fromIndex < 0) return queue.slice()
  const next = queue.slice()
  const [item] = next.splice(fromIndex, 1)
  next.splice(clampIndex(targetIndex, next.length), 0, item)
  return next
}

export function removeQueuedMessage(queue: AgentQueuedMessage[], id: string): AgentQueuedMessage[] {
  return queue.filter((item) => item.id !== id)
}

export function shiftQueuedMessage(queue: AgentQueuedMessage[]): { item: AgentQueuedMessage | null; queue: AgentQueuedMessage[] } {
  if (!queue.length) return { item: null, queue: [] }
  const [item, ...rest] = queue
  return { item, queue: rest }
}
