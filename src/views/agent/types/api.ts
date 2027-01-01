import type { AgentSession } from './session.ts'
import type {AgentWorkflow} from '@/views/agent/types/workflow'
import type {SessionActionRequest,SessionShare,SharedSessionPage} from '@/views/agent/types/sessionActions'
import type {ConfigScope,SubagentProfile,SubagentProfileData,SubagentOptions,InstructionDocument} from '@/views/agent/types/configuration'

export interface PluginResponse<T = unknown> {
  ok?: boolean
  status?: number
  data?: T
  json?: () => Promise<T>
  text?: () => Promise<string>
}

export interface PluginHttpClient {
  request: (urlOrConfig: string | Record<string, unknown>, options?: Record<string, unknown>, requestOptions?: Record<string, unknown>) => Promise<PluginResponse>
}

export interface AgentListResponse<T> {
  list: T[]
  questions?: AgentQuestionDto[]
  context?: import('@/views/agent/types/session').AgentContextStatus | null
  maxPage?: number
  total?:number
  currentPage?: number
  /** 是否还有更早的记录可加载。 */
  has_more?: boolean
  /** 本页最早一条的序号，供「加载更早」作为游标。 */
  before_seq?: number | null
  /** 当前会话的事件水位；前端据此设置重连重放游标，避免重复渲染已加载的历史。 */
  latest_event_sequence?: number
}

export interface AgentQuestionDto {
  request_id: string
  questions: Array<{ id: string; question: string; header: string; options: Array<{ label: string; description: string }>; multi_select: boolean }>
  answers: Record<string, string>
  answered: boolean
  status: string
  deferred: boolean
  created_at: string
  run_id: string
  expires_at: string
}

export interface AgentMessageDto {
  id: string
  role: 'user' | 'assistant' | 'system'
  content?: string
  run_id?: string
  tool_calls?: Array<Record<string, unknown>>
  tool_call_id?: string
  seq?: number
  metadata?: Record<string, unknown>
  created_at?: string
}

/** 跨会话搜索的一条命中结果。 */
export interface AgentSearchHit {
  state?:string
  pinned?:boolean
  session_id: string
  session_title: string
  /** ``title`` 为会话标题命中；``content`` 为消息内容命中。 */
  match_type: 'title' | 'content'
  message_id: string
  role: string
  /** 命中位置附近的片段；整条消息不进入搜索结果。 */
  snippet: string
  created_at: string
}

/** 跨会话搜索响应。 */
export interface AgentSearchResponse {
  list: AgentSearchHit[]
  query: string
  maxPage?: number
  currentPage?: number
}

export interface AgentCreateSessionPayload {
  title: string
  mode?: 'build' | 'plan'
}

export interface AgentToolActionPayload {
  session_id: string
  action: 'retry' | 'query-node-result' | 'stop-task' | 'inspect-task' | 'remove-task'
  tool_name?: string
  args?: Record<string, unknown>
  request_id?: string
  task_id?: string
}

export interface AgentToolActionResult {
  run_id?: string
  status?: string
  operation_id?: string
  /** 工具返回体：不同工具可能是对象、数组或纯文本，读取方需自行收窄。 */
  result?: unknown
  task_id?: string
  agent_name?: string
  description?: string
  prompt?: string
  started_at?: string
  completed_at?: string
  error?: string
}

/** 会话临时工作区里的一个文件。 */
export interface WorkspaceFile {
  artifact_id: string
  name: string
  /** 会话内虚拟路径（Agent 写入的文件有值；用户直传的扁平文件为空）。 */
  path?: string
  content_type?: string
  size_bytes: number
  status?: string
  created_at?: string
  version?: number
}

/** 单个产物的详情；GET 时附带短期预签名下载链接。 */
export interface AgentArtifactDetail {
  artifact_id: string
  file_name?: string
  path?: string
  content_type?: string
  size_bytes?: number
  sha256?: string
  status?: string
  expires_at?: string
  version?: number
  session_id?: string
  created_at?: string
  download_url?: string
}

/** 可选的模型条目；只含展示信息，端点与密钥由服务端保管。 */
export interface AgentModelOption {
  provider_key: string
  provider_display_name?: string
  /** 供应商目录里的模型名；旧数据可能为空（回退到供应商单一模型）。 */
  model_name?: string
  display_name: string
  context_window: number
  supports_tools: boolean
  /** 多模态输入能力，例如 ["text", "image"]。 */
  input_types?: string[]
  /** 模型的最大输出 token；0 表示未声明。 */
  max_output_tokens?: number
  /** 是否支持思考（reasoning）。 */
  supports_reasoning?: boolean
  /**
   * 模型声明支持的思考档位（`off` / `low` / `medium` / `high` / `max` / `xhigh`）。
   *
   * 不同模型支持的范围不同（有的只有开/关两档）；空数组表示不支持推理。
   */
  reasoning_levels?: string[]
  /** 是否为当前默认选择（后端 `/models` 逐项下发）。 */
  is_default?: boolean
  /** 后端给的复合选择键，与 `modelSelectionKey()` 同构。 */
  selection_key?: string
}

/**
 * 模型选择器使用的主键。
 *
 * 一个供应商可以挂多个模型，因此 ``provider_key`` 单键不足以定位选择。
 * 用 ``provider::model`` 复合键保证唯一；未声明模型的旧数据回退为
 * 纯 ``provider_key``，与会话里既有存的 provider_key 保持兼容。
 *
 * @param option 模型条目。
 * @returns 选择器与 PATCH 共用的稳定 key。
 */
export function modelSelectionKey(option: AgentModelOption): string {
  const provider = String(option.provider_key || '').trim()
  const model = String(option.model_name || '').trim()
  if (!model || model === provider) return provider
  return `${provider}::${model}`
}

/**
 * 把复合 key 拆回供应商与模型两段。
 *
 * @param key 来自选择器的复合 key。
 * @returns 供应商标识与模型名；模型名可能为空。
 */
export function splitModelSelectionKey(key: string): { providerKey: string; modelName: string } {
  const raw = String(key || '')
  const index = raw.indexOf('::')
  if (index === -1) return { providerKey: raw.trim(), modelName: '' }
  return {
    providerKey: raw.slice(0, index).trim(),
    modelName: raw.slice(index + 2).trim(),
  }
}

export interface AgentModelListResponse {
  models: AgentModelOption[]
  /** 后端给出的默认选择键（复合键 `provider::model`）。 */
  default_selection?: string
  /** 旧字段：仅供应商级默认，缺少具体模型。 */
  default_provider_key?: string
}

/** 工具卡元数据（`GET /tool-cards` 的单条记录）。 */
export interface AgentToolCardDescriptor {
  card_key: string
  kind?: string
  tool_names: string[]
  operation_ids: string[]
  statuses?: string[]
  priority: number
  /** 展示名的 i18n key；缺失时前端回退到 `card_key`。 */
  label_key?: string
}

export interface AgentToolCardCatalogResponse {
  list: AgentToolCardDescriptor[]
}

export interface AgentApiClient {
  listSubagentProfiles:()=>Promise<{list:SubagentProfile[];can_manage_system:boolean}>
  subagentProfileOptions:()=>Promise<SubagentOptions>
  createSubagentProfile:(data:SubagentProfileData & {client_request_id:string})=>Promise<SubagentProfile>
  updateSubagentProfile:(id:string,data:SubagentProfileData & {expected_version:number})=>Promise<SubagentProfile>
  deleteSubagentProfile:(id:string,version:number)=>Promise<void>
  readInstructions:(scope:ConfigScope)=>Promise<InstructionDocument>
  writeInstructions:(scope:ConfigScope,content:string,version:number)=>Promise<InstructionDocument>
  listTools:(sessionId?:string,purpose?:'configuration')=>Promise<AgentListResponse<{name:string;description:string;category:string;risk_level:string;source_plugin_id:string}>>
  listSessions: (options?:{state?:'open'|'archived'|'all';page?:number;pageSize?:number}) => Promise<AgentListResponse<AgentSession>>
  sessionAction:(sessionId:string,request:SessionActionRequest)=>Promise<AgentSession>
  listSessionShares:(sessionId:string)=>Promise<AgentListResponse<SessionShare>>
  createSessionShare:(sessionId:string,request:{client_request_id:string;expected_version:number;expires_in_days:number})=>Promise<SessionShare>
  revokeSessionShare:(shareId:string)=>Promise<void>
  readSessionShare:(shareId:string,token:string,afterSeq?:number)=>Promise<SharedSessionPage>
  getSession: (sessionId: string) => Promise<AgentSession>
  getWorkflow:(sessionId:string)=>Promise<AgentWorkflow>
  steerChild:(sessionId:string,data:{subagent_id:string;request_id:string;content:string})=>Promise<{subagent_id:number;seq:number}>
  steerRun:(sessionId:string,data:{run_id:string;request_id:string;content:string})=>Promise<{message_id:string;seq:number;run_id:string;content:string;created_at:string}>
  /** 跨会话搜索：标题匹配 + 消息内容命中片段，结果有界。 */
  searchSessions: (query: string, limit?: number) => Promise<AgentSearchResponse>
  createSession: (payload: AgentCreateSessionPayload) => Promise<AgentSession>
  deleteSession: (session: AgentSession) => Promise<void>
  listMessages: (sessionId: string, options?: { limit?: number; beforeSeq?: number }) => Promise<AgentListResponse<AgentMessageDto>>
  runToolAction: (payload: AgentToolActionPayload) => Promise<AgentToolActionResult>
  /** 读取当前用户可选的模型列表。 */
  listModels: () => Promise<AgentModelListResponse>
  /**
   * 读取可用工具卡元数据（`card_key` / `tool_names` / `priority`）。
   *
   * 只用于给输入框的 `@` 提及提供候选名：它不携带文件路径，也不代表
   * 后端允许调用这些工具——真正的授权仍在工具执行链路里。
   */
  listToolCards: () => Promise<AgentToolCardCatalogResponse>
  /** 更新会话的模型选择。 */
  updateSessionProvider: (sessionId: string, providerKey: string, expectedVersion?: number) => Promise<AgentSession>
  updateSessionPermissionMode: (sessionId: string, mode: import('@/views/agent/types/session').AgentPermissionMode, expectedVersion: number) => Promise<AgentSession>
  /** 读取会话工作区文件。 */
  listWorkspace: (sessionId: string) => Promise<{ list: WorkspaceFile[]; total_bytes: number }>
  /** 读取单个产物详情（含短期下载链接）；用于工作区卡片换新链接。 */
  fetchArtifact: (artifactId: string) => Promise<AgentArtifactDetail>
  /** 删除工作区中的单个文件。 */
  deleteWorkspaceFile: (artifactId: string, expectedVersion: number) => Promise<void>
  /** 清空会话工作区。 */
  clearWorkspace: (sessionId: string) => Promise<{ deleted: string[]; failed: string[] }>
}
