export type AgentSessionMode = 'build' | 'plan'
export type AgentPermissionMode = 'read_only' | 'plan' | 'accept_edits' | 'full_access'
/**
 * 思考强度档位。
 *
 * 与后端适配器白名单一致：`auto`（跟随系统默认）与 `off`（显式关闭）是
 * 元档位，其余为供应商档位；`max` / `xhigh` 是两个独立档位（适配器里
 * 都折算成 high，但语义上分别对应不同供应商的最高档）。
 */
export type AgentThinkingMode = 'auto' | 'off' | 'low' | 'medium' | 'high' | 'max' | 'xhigh'
export type AgentConnectionState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed' | 'failed'

export interface AgentHistoryState {
  hasMore: boolean
  beforeSeq: number | null
  loading: boolean
  failed: boolean
}

export interface AgentSession {
  pinned?:boolean
  fork_source_id?:string
  id: string
  version?: number
  title: string
  state?: string
  mode?: AgentSessionMode
  permission_mode?: AgentPermissionMode
  /** 会话选择的供应商；为空表示使用系统默认供应商。 */
  provider_key?: string
  /** 该供应商目录里的具体模型名；为空表示跟随供应商的默认模型。 */
  model_name?: string
  created_at?: string
  updated_at?: string
  metadata?: Record<string, unknown>
  run_state?: AgentSessionRunState | Record<string, unknown> | null
  latest_run?: AgentSessionRunState | Record<string, unknown> | null
}

export interface AttachmentItem {
  artifact_id: string
  name: string
  mime_type: string
  size: number
}

export interface AgentQueuedMessagePayload {
  content: string
  attachments: AttachmentItem[]
  thinkingMode: AgentThinkingMode
}

export interface AgentQueuedMessage extends AgentQueuedMessagePayload {
  id: string
  createdAt: string
}

export interface AgentBackgroundTask {
  id: string
  title: string
  description: string
  state: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
  message?: string
  createdAt: string
}

export interface AgentSessionRunState {
  running: boolean
  status: 'running' | 'completed' | 'failed' | 'aborted'
  runId?: string
  startedAt?: string
  endedAt?: string
  durationMs?: number
}

export interface AgentContextStatus {
  cache_hit_ratio?: number
  current_tokens?: number
  window_tokens?: number
  threshold_tokens?: number
  usage_ratio?: number
  /** 用量告警级别，由服务端按阈值判定。 */
  level?: 'normal' | 'warning' | 'critical'
  needs_compaction?: boolean
  message_count?: number
  compacted?: boolean
  before_tokens?: number
  after_tokens?: number
  summarized_messages?: number
  retained_messages?: number
  retention_ratio?: number
  model_name?: string
  breakdown?: AgentContextBreakdownItem[] | Record<string, number | AgentContextBreakdownItem>
  system_tools_tokens?: number
  system_prompt_tokens?: number
  skills_tokens?: number
  messages_tokens?: number
  other_tokens?: number
}

export interface AgentContextBreakdownItem {
  key?: string
  label?: string
  tokens?: number
  ratio?: number
  percent?: number
  color?: string
}
