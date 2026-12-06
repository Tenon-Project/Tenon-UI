import type { AttachmentItem } from './session.ts'
import type {UiResponsePointer} from '@/views/agent/types/forms'

export interface BaseAgentEvent {
  eventId: string
  sessionId: string
  timestamp: string
  runId?: string
  /** 实时事件流的序号，用于断线重放去重。 */
  sequence?: number
  /** 历史消息的序号（REST 分页游标），与事件序号属于不同空间。 */
  messageSequence?: number
}

export type RunPhase =
  | 'idle'
  | 'connecting'
  | 'generating'
  | 'executing_tool'
  | 'waiting_approval'
  | 'aborting'
  | 'completed'
  | 'failed'
  | 'disconnected'

export interface UserMessageEvent extends BaseAgentEvent {
  kind: 'user_message'
  content: string
  attachments: AttachmentItem[]
}

export interface AssistantTextEvent extends BaseAgentEvent {
  kind: 'assistant_text'
  content: string
  done: boolean
  isStreaming: boolean
  append?: boolean
  sequence?: number
}

export interface AssistantThinkingEvent extends BaseAgentEvent {
  kind: 'assistant_thinking'
  content: string
  done: boolean
  isStreaming: boolean
  append?: boolean
  sequence?: number
  durationMs?: number
}

export interface AssistantStatusEvent extends BaseAgentEvent {
  kind: 'assistant_status'
  phase: RunPhase
  label: string
  startedAt?: string
  endedAt?: string
  durationMs?: number
}

export interface ToolCallEvent extends BaseAgentEvent {
  historical?:boolean
  kind: 'tool_call'
  toolCallId: string
  toolName: string
  sourcePluginId?: string
  args: Record<string, unknown>
  result?: unknown
  error?: string
  status: 'idle' | 'running' | 'completed' | 'failed' | 'waiting_approval'
  riskLevel?: string
  display?: Record<string, unknown>
  uiResponse?:UiResponsePointer
  uiVersion?:number
  uiExpired?:boolean
}

export interface ToolCardAction {
  type: string
  label?: string
  tool?: Record<string, unknown>
  data?: Record<string, unknown>
  route?: {
    name?: string
    path?: string
    query?: Record<string, unknown>
    params?: Record<string, unknown>
  }
  otpCode?: string
}

export interface ToolCardActionEvent {
  event: ToolCallEvent
  action: ToolCardAction
}

export interface ApprovalRequestEvent extends BaseAgentEvent {
  kind: 'approval_request'
  approvalId: string
  toolCallId: string
  toolName: string
  args: Record<string, unknown>
  riskLevel: string
  display?: Record<string, unknown>
  warning?: string
  needsOtp: boolean
  expiresAt: string
}

export interface ArtifactEvent extends BaseAgentEvent {
  kind: 'artifact'
  artifactId: string
  fileName: string
  mimeType: string
  sizeBytes: number
  url?: string
}

export interface FileChangeItem {
  path: string
  changeType: 'added' | 'removed' | 'modified'
  additions?: number
  deletions?: number
  diff?: string
}

export interface FileChangeEvent extends BaseAgentEvent {
  kind: 'file_change'
  changes: FileChangeItem[]
  summary: { added: number; removed: number; modified: number }
}

export interface ErrorEvent extends BaseAgentEvent {
  kind: 'error'
  message: string
  retryable: boolean
}

export interface ConnectionEvent extends BaseAgentEvent {
  kind: 'connection'
  state: 'connecting' | 'open' | 'reconnecting' | 'closed'
  error?: string
}

export type AgentEvent =
  | UserMessageEvent
  | AssistantTextEvent
  | AssistantThinkingEvent
  | AssistantStatusEvent
  | ToolCallEvent
  | ApprovalRequestEvent
  | ArtifactEvent
  | FileChangeEvent
  | ErrorEvent
  | ConnectionEvent
