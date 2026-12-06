/**
 * NodeControlClient — typed WebSocket client for node control.
 * 封装 JWT 认证后的 WebSocket 连接，提供类型安全的 node control 操作。
 */
import { createAccessTokenWsUrl, createSignedNodeControlWebSocket, getNodeControlWebSocketUrl } from '@/shared/realtime/client'
import type {
  ProcessListLoadRequest,
  TerminalLoginRequest,
  TerminalInputRequest,
  TerminalResizeRequest,
  ProcessKillRequest,
  FileActionRequest,
  DockerActionRequest,
  RemoteDesktopCreateRequest,
  PerformanceQueryRequest,
  NodeControlMessage,
  NodeControlInboundMessageMap,
  NodeControlOutboundMessageMap,
} from '../protocol'
import { isNodeControlMessage } from '../protocol'

export type NodeControlMessageHandler = (data: unknown, message: NodeControlMessage) => void
export type TypedNodeControlMessageHandler<K extends keyof NodeControlInboundMessageMap> = (
  data: NodeControlInboundMessageMap[K],
  message: NodeControlMessage,
) => void
type MessageHandler = NodeControlMessageHandler
type TypedMessageHandler<K extends keyof NodeControlInboundMessageMap> = TypedNodeControlMessageHandler<K>
export type NodeControlConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error' | 'disconnected'

export interface NodeControlConnectionSnapshot {
  readonly status: NodeControlConnectionStatus
  readonly nodeUuid: string
  readonly reconnectAttempt: number
  readonly error: string | null
}

type ConnectionHandler = (snapshot: NodeControlConnectionSnapshot) => void
const DEFAULT_RECONNECT_DELAY_MS = 3000
const DEFAULT_MAX_RECONNECT_DELAY_MS = 30000

export interface NodeControlClientOptions {
  readonly reconnectDelayMs?: number
  readonly maxReconnectDelayMs?: number
}

export interface NodeControlPort {
  subscribe<K extends keyof NodeControlInboundMessageMap>(action: K, handler: TypedNodeControlMessageHandler<K>): () => void
  subscribe(action: string, handler: NodeControlMessageHandler): () => void
  subscribeAll(handler: NodeControlMessageHandler): () => void
  send<K extends keyof NodeControlOutboundMessageMap>(action: K, data: NodeControlOutboundMessageMap[K]): boolean
  send(action: string, data?: unknown): boolean
}

export class NodeControlClient implements NodeControlPort {
  private ws: WebSocket | null = null
  private handlers = new Map<string, Set<MessageHandler>>()
  private nodeUuid: string = ''
  private connectGeneration = 0
  private connectionHandlers = new Set<ConnectionHandler>()
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempt = 0
  private reconnectEnabled = false
  private connection: NodeControlConnectionSnapshot = Object.freeze({
    status: 'idle',
    nodeUuid: '',
    reconnectAttempt: 0,
    error: null,
  })

  constructor(private readonly options: NodeControlClientOptions = {}) {}

  async connect(nodeUuid: string) {
    if (
      nodeUuid === this.nodeUuid &&
      (this.connection.status === 'connecting' || this.connection.status === 'connected' || this.connection.status === 'reconnecting')
    ) return
    this.reconnectEnabled = false
    this._clearReconnectTimer()
    this._closeSocket()
    const generation = ++this.connectGeneration
    this.nodeUuid = nodeUuid
    this.reconnectAttempt = 0
    this.reconnectEnabled = true
    this._setConnection({ status: 'connecting', nodeUuid, reconnectAttempt: 0, error: null })
    await this._openSocket(generation)
  }

  private async _openSocket(generation: number) {
    const nodeUuid = this.nodeUuid
    try {
      // 工作台连接是长期会话，必须用 access token 建连：一次性票据只有
      // 60 秒有效期，过后任何上行消息都会被判无效并断开，表现为周期性
      // "刷一下连接中"。无 token 时该函数内部回退到票据。
      const wsUrl = await createAccessTokenWsUrl(getNodeControlWebSocketUrl(nodeUuid))
      if (generation !== this.connectGeneration || !this.reconnectEnabled) return
      // 真正开始重试时把上一轮的 error 提示降级为"正在重连"，
      // 让界面从错误态过渡到重试态，而不是一直停在错误上。
      if (this.connection.status === 'error') {
        this._setConnection({
          status: 'reconnecting',
          nodeUuid,
          reconnectAttempt: this.reconnectAttempt,
          error: this.connection.error,
        })
      }
      const socket = createSignedNodeControlWebSocket(wsUrl)
      this.ws = socket
      socket.onopen = () => {
        if (generation !== this.connectGeneration || socket !== this.ws) return
        this.reconnectAttempt = 0
        this._setConnection({ status: 'connected', nodeUuid, reconnectAttempt: 0, error: null })
      }
      socket.onmessage = (ev) => this._handleMessage(ev)
      socket.onerror = (ev) => {
        if (generation !== this.connectGeneration || socket !== this.ws) return
        console.error('[NodeControl] error', ev)
        this._setConnection({
          status: 'error',
          nodeUuid,
          reconnectAttempt: this.reconnectAttempt,
          error: 'WebSocket transport error',
        })
        this.ws = null
        socket.onopen = null
        socket.onmessage = null
        socket.onerror = null
        socket.onclose = null
        socket.close()
        this._emit('disconnected', null)
        this._scheduleReconnect(generation)
      }
      socket.onclose = () => {
        if (generation !== this.connectGeneration || socket !== this.ws) return
        this.ws = null
        this._emit('disconnected', null)
        this._scheduleReconnect(generation)
      }
    } catch (error) {
      if (generation !== this.connectGeneration || !this.reconnectEnabled) return
      console.error('[NodeControl] connect failed', error)
      this._setConnection({
        status: 'error',
        nodeUuid,
        reconnectAttempt: this.reconnectAttempt,
        error: error instanceof Error ? error.message : String(error),
      })
      this._emit('disconnected', null)
      this._scheduleReconnect(generation)
    }
  }

  disconnect() {
    this.reconnectEnabled = false
    this.connectGeneration += 1
    this._clearReconnectTimer()
    this._closeSocket()
    this._setConnection({ status: 'disconnected', nodeUuid: this.nodeUuid, reconnectAttempt: 0, error: null })
  }

  subscribeConnection(handler: ConnectionHandler) {
    this.connectionHandlers.add(handler)
    handler(this.connection)
    return () => this.connectionHandlers.delete(handler)
  }

  subscribe<K extends keyof NodeControlInboundMessageMap>(action: K, handler: TypedMessageHandler<K>): () => void
  subscribe(action: string, handler: MessageHandler): () => void
  subscribe(action: string, handler: MessageHandler) {
    if (!this.handlers.has(action)) this.handlers.set(action, new Set())
    this.handlers.get(action)!.add(handler)
    return () => this.handlers.get(action)?.delete(handler)
  }

  subscribeAll(handler: MessageHandler) {
    return this.subscribe('*', handler)
  }

  private _emit(action: string, data: unknown) {
    const message: NodeControlMessage = { action, data }
    this.handlers.get(action)?.forEach(h => h(data, message))
    this.handlers.get('*')?.forEach(h => h(data, message))
  }

  private _setConnection(snapshot: NodeControlConnectionSnapshot) {
    if (
      this.connection.status === snapshot.status &&
      this.connection.nodeUuid === snapshot.nodeUuid &&
      this.connection.reconnectAttempt === snapshot.reconnectAttempt &&
      this.connection.error === snapshot.error
    ) return
    this.connection = Object.freeze({ ...snapshot })
    this.connectionHandlers.forEach(handler => handler(this.connection))
  }

  private _scheduleReconnect(generation: number) {
    if (!this.reconnectEnabled || generation !== this.connectGeneration || this.reconnectTimer) return
    this.reconnectAttempt += 1
    const reconnectError = this.connection.error
    // 首次重连由 error 状态进入：保留 error 直到真正开始重试，界面才能
    // 呈现故障原因；直接从 error 改写为 reconnecting 会让错误状态永远
    // 渲染不出来（两次赋值在同一轮任务里，Vue 只看到最后一次）。
    // 后续重试期间用 reconnecting 表达"正在重试"。
    const nextStatus = this.connection.status === 'error' ? 'error' : 'reconnecting'
    this._setConnection({
      status: nextStatus,
      nodeUuid: this.nodeUuid,
      reconnectAttempt: this.reconnectAttempt,
      error: reconnectError,
    })
    const baseDelay = Math.max(0, this.options.reconnectDelayMs ?? DEFAULT_RECONNECT_DELAY_MS)
    const maxDelay = Math.max(baseDelay, this.options.maxReconnectDelayMs ?? DEFAULT_MAX_RECONNECT_DELAY_MS)
    const delay = Math.min(maxDelay, baseDelay * (2 ** Math.max(0, this.reconnectAttempt - 1)))
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      void this._openSocket(generation)
    }, delay)
  }

  private _clearReconnectTimer() {
    if (!this.reconnectTimer) return
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
  }

  private _closeSocket() {
    if (!this.ws) return
    const socket = this.ws
    this.ws = null
    socket.onopen = null
    socket.onmessage = null
    socket.onerror = null
    socket.onclose = null
    socket.close()
  }

  private _handleMessage(ev: MessageEvent) {
    try {
      const parsed: unknown = JSON.parse(String(ev.data ?? ''))
      if (!isNodeControlMessage(parsed)) throw new Error('Invalid node control message envelope')
      const msg = parsed
      this._emit(msg.action, msg.data)
    } catch (e) {
      console.error('[NodeControl] parse error', e)
    }
  }

  send<K extends keyof NodeControlOutboundMessageMap>(action: K, data: NodeControlOutboundMessageMap[K]): boolean
  send(action: string, data?: unknown): boolean
  send(action: string, data?: unknown): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) {
      console.warn('[NodeControl] not connected')
      return false
    }
    try {
      this.ws.send(JSON.stringify({ action, data }))
      return true
    } catch (error) {
      console.error('[NodeControl] send failed', error)
      return false
    }
  }

  terminalLogin(payload: Omit<TerminalLoginRequest, 'node_uuid'>) {
    this.send('terminal:login', { ...payload, node_uuid: this.nodeUuid })
  }
  terminalInput(payload: TerminalInputRequest) {
    this.send('terminal:input', payload)
  }
  terminalResize(payload: TerminalResizeRequest) {
    this.send('terminal:resize', payload)
  }
  terminalClose() {
    this.send('terminal:close')
  }

  requestProcessList(payload?: ProcessListLoadRequest) {
    this.send('process_list:load', payload || {})
  }
  killProcess(payload: ProcessKillRequest) {
    this.send('process_list:kill', payload)
  }

  fileAction(payload: FileActionRequest) {
    // Use node_file:<action> protocol expected by backend control/files.py
    const action = payload.action || 'list'
    this.send(`node_file:${action}`, payload)
  }

  dockerRequest(payload: DockerActionRequest) {
    this.send('docker:request', payload)
  }

  createRemoteDesktop(payload: RemoteDesktopCreateRequest) {
    this.send('remote_desktop:create', payload)
  }

  queryPerformance(payload?: PerformanceQueryRequest) {
    this.send('performance_record:load', payload || {})
  }
}
