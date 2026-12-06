import { createWsTicketApi } from '@/shared/api/auth'

export const NODE_SYSTEM_LOG_FOLLOW_STREAM_EVENT = 'node.system_log.follow'
export const NODE_SYSTEM_LOG_FOLLOW_STREAM_PURPOSE = 'node_system_log_follow'

export interface NodeSystemLogFollowStreamEvent {
  follow_id: string
  event: 'node.system_log.follow.entry' | 'node.system_log.follow.status'
  sequence?: number
  entry?: string
  phase?: string
  status?: string
  entry_count?: number
  error_code?: string
  error_message?: string
}

export interface NodeSystemLogFollowStreamTicket {
  url: string
  expires_at: number
}

export interface NodeSystemLogFollowStreamClientOptions {
  followId: string
  path: string
  purpose?: string
  fetchTicket?: () => Promise<NodeSystemLogFollowStreamTicket>
  onError?: (error: Error) => void
  onStatus?: (status: NodeSystemLogFollowStreamStatus) => void
  maxReconnectAttempts?: number
}

export type NodeSystemLogFollowStreamStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed' | 'failed'

const appendTicket = (path: string, ticket: string): string => `${path}${path.includes('?') ? '&' : '?'}ws_ticket=${encodeURIComponent(ticket)}`
const toAbsoluteUrl = (url: string): string => (url.startsWith('http://') || url.startsWith('https://') || typeof window === 'undefined' ? url : new URL(url, window.location.origin).toString())

const parseEvent = (raw: string, followId: string): NodeSystemLogFollowStreamEvent | null => {
  try {
    const value = JSON.parse(raw) as Record<string, unknown>
    if (value.follow_id !== followId || (value.event !== 'node.system_log.follow.entry' && value.event !== 'node.system_log.follow.status')) return null
    if (value.event === 'node.system_log.follow.entry' && (typeof value.sequence !== 'number' || typeof value.entry !== 'string')) return null
    return value as unknown as NodeSystemLogFollowStreamEvent
  } catch {
    return null
  }
}

export class NodeSystemLogFollowStreamClient {
  private source: EventSource | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempts = 0
  private explicitlyClosed = false
  private status: NodeSystemLogFollowStreamStatus = 'idle'
  private readonly handlers = new Set<(event: NodeSystemLogFollowStreamEvent) => void>()
  private readonly options: Required<Pick<NodeSystemLogFollowStreamClientOptions, 'followId' | 'path' | 'purpose' | 'maxReconnectAttempts'>> & Pick<NodeSystemLogFollowStreamClientOptions, 'onError' | 'onStatus'> & { fetchTicket: () => Promise<NodeSystemLogFollowStreamTicket> }

  constructor(options: NodeSystemLogFollowStreamClientOptions) {
    const purpose = options.purpose || NODE_SYSTEM_LOG_FOLLOW_STREAM_PURPOSE
    this.options = {
      ...options,
      purpose,
      maxReconnectAttempts: options.maxReconnectAttempts ?? 5,
      fetchTicket: options.fetchTicket ?? (() => this.fetchTicket()),
    }
  }

  onEvent(handler: (event: NodeSystemLogFollowStreamEvent) => void): void { this.handlers.add(handler) }
  offEvent(handler: (event: NodeSystemLogFollowStreamEvent) => void): void { this.handlers.delete(handler) }

  async connect(): Promise<void> {
    this.explicitlyClosed = false
    this.reconnectAttempts = 0
    await this.openOnce()
  }

  close(): void {
    this.explicitlyClosed = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.closeSource()
    this.setStatus('closed')
  }

  private async fetchTicket(): Promise<NodeSystemLogFollowStreamTicket> {
    const response = await createWsTicketApi({ path: this.options.path, purpose: this.options.purpose, session_id: this.options.followId })
    const ticket = response?.data?.data?.ticket ?? response?.data?.ticket
    const expires = Number(response?.data?.data?.expires ?? response?.data?.expires ?? 0)
    if (typeof ticket !== 'string' || !ticket) throw new Error('日志跟随实时票据缺失')
    return { url: appendTicket(this.options.path, ticket), expires_at: Number.isFinite(expires) && expires > 0 ? expires : Math.floor(Date.now() / 1000) + 60 }
  }

  private async openOnce(): Promise<void> {
    this.setStatus(this.reconnectAttempts ? 'reconnecting' : 'connecting')
    try {
      const ticket = await this.options.fetchTicket()
      this.closeSource()
      const source = new EventSource(toAbsoluteUrl(ticket.url))
      this.source = source
      const receive = (event: Event) => {
        const parsed = parseEvent(String((event as MessageEvent<string>).data || ''), this.options.followId)
        if (!parsed) return
        for (const handler of this.handlers) handler(parsed)
      }
      source.addEventListener(NODE_SYSTEM_LOG_FOLLOW_STREAM_EVENT, receive as EventListener)
      source.addEventListener('message', receive as EventListener)
      source.addEventListener('open', () => { this.reconnectAttempts = 0; this.setStatus('open') })
      source.addEventListener('error', () => {
        if (this.explicitlyClosed) return
        this.options.onError?.(new Error('日志跟随实时通道断开'))
        source.close()
        this.scheduleReconnect()
      })
    } catch (error) {
      this.options.onError?.(error instanceof Error ? error : new Error(String(error)))
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect(): void {
    if (this.explicitlyClosed) return
    if (this.reconnectAttempts >= this.options.maxReconnectAttempts) { this.setStatus('failed'); return }
    const delay = Math.min(30000, 1000 * 2 ** this.reconnectAttempts)
    this.reconnectAttempts += 1
    this.setStatus('reconnecting')
    this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; void this.openOnce() }, delay)
  }

  private closeSource(): void { this.source?.close(); this.source = null }
  private setStatus(status: NodeSystemLogFollowStreamStatus): void { if (this.status !== status) { this.status = status; this.options.onStatus?.(status) } }
}

export const __testing__ = { appendTicket, parseEvent, toAbsoluteUrl }
