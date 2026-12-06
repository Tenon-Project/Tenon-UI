export const SSE_EVENT_ID_FIELD = "_sse_event_id"

export class SseEventDeduplicator {
  private readonly seen = new Set<string>()
  private readonly order: string[] = []

  constructor(private readonly maxSize = 100) {}

  isDuplicate(event: Record<string, unknown>): boolean {
    const eventId = event[SSE_EVENT_ID_FIELD]
    if (typeof eventId !== "string" || !eventId) {
      return false
    }
    if (this.seen.has(eventId)) {
      return true
    }
    this.seen.add(eventId)
    this.order.push(eventId)
    while (this.order.length > this.maxSize) {
      const expired = this.order.shift()
      if (expired) {
        this.seen.delete(expired)
      }
    }
    return false
  }
}
