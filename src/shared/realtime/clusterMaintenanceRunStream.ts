import { createWsTicketApi } from '@/shared/api/auth'
import { SseEventDeduplicator } from '@/shared/realtime/sseEventDedupe'

export const CLUSTER_MAINTENANCE_RUN_STREAM_EVENT = 'cluster.maintenance.run.changed'
export const CLUSTER_MAINTENANCE_RUN_STREAM_PURPOSE = 'cluster_maintenance_run'

export interface ClusterMaintenanceRunStreamEvent {
  run_id: string
  status: string
  phase: string
  _sse_event_id?: string
}

type StreamStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed' | 'failed'
type Ticket = { url: string; expires_at: number }

const pathFor = (runId: string) => `/api/cluster-maintenance-runs/${runId}/stream/sse`
const toAbsoluteUrl = (url: string) => (url.startsWith('http://') || url.startsWith('https://') || typeof window === 'undefined' ? url : new URL(url, window.location.origin).toString())
const appendTicket = (path: string, ticket: string) => `${path}?ws_ticket=${encodeURIComponent(ticket)}`

const parseEvent = (raw: string, runId: string): ClusterMaintenanceRunStreamEvent | null => {
  try {
    const value = JSON.parse(raw) as Record<string, unknown>
    if (value.run_id !== runId || typeof value.status !== 'string' || typeof value.phase !== 'string') return null
    return value as unknown as ClusterMaintenanceRunStreamEvent
  } catch {
    return null
  }
}

export class ClusterMaintenanceRunStreamClient {
  private source: EventSource | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempts = 0
  private closed = false
  private readonly deduplicator = new SseEventDeduplicator()
  private readonly handlers = new Set<(event: ClusterMaintenanceRunStreamEvent) => void>()

  constructor(private readonly runId: string, private readonly onStatus?: (status: StreamStatus) => void) {}

  onEvent(handler: (event: ClusterMaintenanceRunStreamEvent) => void): void { this.handlers.add(handler) }
  offEvent(handler: (event: ClusterMaintenanceRunStreamEvent) => void): void { this.handlers.delete(handler) }

  async connect(): Promise<void> {
    this.closed = false
    this.reconnectAttempts = 0
    await this.open()
  }

  close(): void {
    this.closed = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.source?.close()
    this.source = null
    this.onStatus?.('closed')
  }

  private async ticket(): Promise<Ticket> {
    const path = pathFor(this.runId)
    const response = await createWsTicketApi({ purpose: CLUSTER_MAINTENANCE_RUN_STREAM_PURPOSE, path, session_id: this.runId })
    const ticket = response?.data?.data?.ticket ?? response?.data?.ticket
    const expires = Number(response?.data?.data?.expires ?? response?.data?.expires ?? 0)
    if (typeof ticket !== 'string' || !ticket) throw new Error('集群维护实时票据缺失')
    return { url: appendTicket(path, ticket), expires_at: Number.isFinite(expires) ? expires : 0 }
  }

  private async open(): Promise<void> {
    this.onStatus?.(this.reconnectAttempts ? 'reconnecting' : 'connecting')
    try {
      const ticket = await this.ticket()
      this.source?.close()
      const source = new EventSource(toAbsoluteUrl(ticket.url))
      this.source = source
      const receive = (event: Event) => {
        const parsed = parseEvent(String((event as MessageEvent<string>).data || ''), this.runId)
        if (!parsed || this.deduplicator.isDuplicate(parsed as unknown as Record<string, unknown>)) return
        for (const handler of this.handlers) handler(parsed)
      }
      source.addEventListener(CLUSTER_MAINTENANCE_RUN_STREAM_EVENT, receive as EventListener)
      source.addEventListener('message', receive as EventListener)
      source.addEventListener('open', () => { this.reconnectAttempts = 0; this.onStatus?.('open') })
      source.addEventListener('error', () => { source.close(); this.reconnect() })
    } catch {
      this.reconnect()
    }
  }

  private reconnect(): void {
    if (this.closed) return
    if (this.reconnectAttempts >= 5) { this.onStatus?.('failed'); return }
    const delay = Math.min(30000, 1000 * 2 ** this.reconnectAttempts++)
    this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; void this.open() }, delay)
  }
}

export const __testing__ = { parseEvent, pathFor }
