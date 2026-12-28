import { createWsTicketApi } from '@/shared/api/auth'

export const NODE_SYSTEM_MAINTENANCE_STREAM_EVENT = 'node.system_maintenance'
export const NODE_SYSTEM_MAINTENANCE_STREAM_PURPOSE = 'node_system_maintenance'

export interface NodeSystemMaintenanceStreamEvent {
  operation_id: string
  event: 'progress' | 'result' | 'agent_upgrade'
  operation: Record<string, unknown>
}

const pathFor = (operationId: string) => `/api/nodes/system-maintenance/operations/${encodeURIComponent(operationId)}/stream`
const absolute = (path: string) => typeof window === 'undefined' || /^https?:\/\//.test(path) ? path : new URL(path, window.location.origin).toString()

export class NodeSystemMaintenanceStreamClient {
  private source: EventSource | null = null
  private closed = false
  private retries = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private readonly handlers = new Set<(event: NodeSystemMaintenanceStreamEvent) => void>()

  constructor(private readonly operationId: string) {}
  onEvent(handler: (event: NodeSystemMaintenanceStreamEvent) => void): void { this.handlers.add(handler) }
  close(): void { this.closed = true; this.source?.close(); this.source = null; if (this.timer) clearTimeout(this.timer) }
  async connect(): Promise<void> { this.closed = false; await this.open() }

  private async open(): Promise<void> {
    try {
      const path = pathFor(this.operationId)
      const response = await createWsTicketApi({ path, purpose: NODE_SYSTEM_MAINTENANCE_STREAM_PURPOSE, session_id: this.operationId })
      const ticket = response?.data?.data?.ticket ?? response?.data?.ticket
      if (typeof ticket !== 'string' || !ticket) throw new Error('维护任务实时票据缺失')
      if (this.closed) return
      this.source?.close()
      const source = new EventSource(absolute(`${path}?ws_ticket=${encodeURIComponent(ticket)}`))
      this.source = source
      const receive = (raw: Event) => {
        try {
          const event = JSON.parse(String((raw as MessageEvent<string>).data || '')) as NodeSystemMaintenanceStreamEvent
          if (event.operation_id !== this.operationId || !['progress', 'result', 'agent_upgrade'].includes(event.event) || !event.operation || typeof event.operation !== 'object') return
          this.retries = 0
          for (const handler of this.handlers) handler(event)
        } catch { /* ignore malformed stream frames */ }
      }
      source.addEventListener(NODE_SYSTEM_MAINTENANCE_STREAM_EVENT, receive as EventListener)
      source.addEventListener('message', receive as EventListener)
      source.addEventListener('error', () => { source.close(); this.reconnect() })
    } catch { this.reconnect() }
  }

  private reconnect(): void {
    if (this.closed || this.retries >= 8) return
    const delay = Math.min(30000, 1000 * 2 ** this.retries++)
    this.timer = setTimeout(() => { this.timer = null; void this.open() }, delay)
  }
}
