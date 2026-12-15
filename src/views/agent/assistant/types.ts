import type { InjectionKey } from 'vue'
import type { AgentEvent, ApprovalRequestEvent, ToolCallEvent, ToolCardActionEvent } from '@/views/agent/types/events'
import type { AgentContextStatus, AgentHistoryState, AgentQueuedMessage, AgentQueuedMessagePayload, AgentSession, AgentSessionMode, AgentSessionRunState, AgentThinkingMode } from '@/views/agent/types/session'
import type { AgentModelOption, AgentSearchHit } from '@/views/agent/types/api'
import type { TriggerItem, DirectiveFormatter } from '@assistant-ui/core'
import type {QuestionReceipt,UiResponseInput,UiResponseReceipt} from '@/views/agent/types/forms'

export interface ComposerCatalog {
  tools: TriggerItem[]
  skills: TriggerItem[]
}

export interface AssistantWorkspaceProps {
  apiBase: string
  session: AgentSession | null
  sessions: AgentSession[]
  events: AgentEvent[]
  mode: AgentSessionMode
  busy: boolean
  disabled: boolean
  dock: boolean
  sidebarVisible: boolean
  contextVisible: boolean
  compact: boolean
  providerKey: string
  modelOptions: AgentModelOption[]
  modelsDisabled: boolean
  queuedMessages: AgentQueuedMessage[]
  contextStatus: AgentContextStatus | null
  history?: AgentHistoryState
  canCompact: boolean
  compacting: boolean
  searchApi: (query: string) => Promise<AgentSearchHit[]>
  answerQuestion: (requestId: string, answers: Record<string, string>) => Promise<QuestionReceipt>
  submitUiResponse:(data:UiResponseInput)=>Promise<UiResponseReceipt>
  /**
   * 确保存在激活会话；草稿态（还没有会话）下首个写动作时才物化。
   *
   * 附件上传依赖会话工作区归属，因此在发送前调用；已有会话时为空操作。
   */
  ensureSession: () => Promise<string>
  completionCatalog?: ComposerCatalog
  policyBusy?: boolean
  sessionActionBusy?:boolean
  moreSessions?:boolean
  loadingMoreSessions?:boolean
  /**
   * 每个会话最近一次运行的状态。
   *
   * 侧栏用它显示"运行中"标记。状态由服务端权威快照（会话列表的
   * `run_state`）与实时事件共同维护，因此刷新页面后依然正确。
   */
  runStateBySession: Record<string, AgentSessionRunState>
}

export interface AssistantHost {
  state: () => AssistantWorkspaceProps
  thinkingMode: () => AgentThinkingMode
  changeMode: (mode: AgentSessionMode) => void
  compact: () => void
  openWorkflow?:()=>void
  setMessageFormatter: (formatter:(text:string)=>string, inputFormatter?:DirectiveFormatter) => void
  formatMessage: (text:string) => string
  send: (payload: AgentQueuedMessagePayload) => void
  /**
   * 确保存在激活会话；草稿态下首个写动作（发送/上传附件）时才物化。
   *
   * @returns 激活会话主键；物化失败时 reject。
   */
  ensureSession: () => Promise<string>
  /**
   * 编辑最新一条用户消息并重新运行。
   *
   * @param messageId 目标用户消息的 `eventId`；后端校验必须是最新一条。
   * @param content 新的消息内容。
   */
  edit: (messageId: string, content: string) => void
  stop: () => void
  create: () => void
  select: (id: string) => void
  remove: (id: string) => void
  queueRemove: (id: string) => void
  queueMove: (id: string, index: number) => void
  queueSend: (id: string) => void
  queueEdit: (id: string, payload: AgentQueuedMessagePayload) => void
  answer: (requestId: string, answers: Record<string, string>) => Promise<QuestionReceipt>
  respondUi:(data:UiResponseInput)=>Promise<UiResponseReceipt>
  approve: (event: ApprovalRequestEvent, otp: string, trustSeconds?: number) => void
  reject: (event: ApprovalRequestEvent) => void
  allowSession: (event: ApprovalRequestEvent, otp: string, grantLifetime?: 'session' | 'until' | 'forever', trustSeconds?: number) => void
  toolAction: (payload: ToolCardActionEvent) => void
  findTool: (id: string) => ToolCallEvent | undefined
  findApproval: (id: string) => ApprovalRequestEvent | undefined
}

export const ASSISTANT_HOST: InjectionKey<AssistantHost> = Symbol('agent-assistant-host')
