/**
 * Agent 配置面（供应商 / Skill / MCP / 审计）的 API 访问层。
 *
 * 静态化之前这些请求散落在各组件里、走插件注入的 fetch 风格
 * `httpClient.request(url, { body })`；转入宿主后统一收敛到这里，
 * 使用宿主 axios（带令牌刷新拦截器）与统一响应信封 `{ code, msg, data }`。
 *
 * 组件只拿到已解包的业务数据，不再处理 HTTP 细节。
 */
import http from '@/shared/api/http'

/** 供应商模型目录项（后端字段形态）。 */
export interface AgentProviderModel {
  /** 后端字段：模型标识。 */
  model_name?: string
  /** 兼容前端既有的 `name` 读法。 */
  name?: string
  id?: string
  display_name?: string
  context_window?: number
  supports_tools?: boolean
  max_output_tokens?: number
  input_types?: string[]
  enabled?: boolean
}

/** 供应商记录（管理列表用）。 */
export interface AgentProviderRecord {
  id: string
  provider_key: string
  display_name: string
  endpoint_type: string
  base_url?: string
  model_name?: string
  models?: AgentProviderModel[]
  has_secret?: boolean
  is_default: boolean
  enabled: boolean
  version: number
  created_at?: string
}

/** Skill 记录（管理列表用）。 */
export interface AgentSkillRecord {
  id?: number
  skill_key: string
  display_name: string
  description: string
  prompt_template: string
  allowed_tools: string[]
  is_system?: boolean
  enabled: boolean
  metadata?: Record<string, unknown>
  scope?: string
  owner_user_id?: number
  version?: number
}

/** MCP 工具草案。 */
export interface AgentMcpToolDraft {
  name: string
  description?: string
  inputSchemaText: string
}

/** MCP 服务器表单模型。 */
export interface AgentMcpServerFormModel {
  server_key: string
  display_name: string
  transport_type: string
  endpoint_url: string
  enabled: boolean
  metadata?: { tools?: AgentMcpToolDraft[] } & Record<string, unknown>
}

/** MCP 服务器记录（管理列表用）。 */
export interface AgentMcpServerRecord extends AgentMcpServerFormModel {
  id?: number
  scope?: string
  version?: number
}

/** 审计会话摘要。 */
export interface AgentAuditSession {
  id: string
  session_id: string
  session_title: string
  event_count: number
  tool_call_count: number
  approval_count: number
  highest_risk_level: string
  latest_action: string
  latest_status: string
  last_event_at: string
  recent_tools?: string[]
}

/** 审计明细条目。 */
export interface AgentAuditDetail {
  id: string
  action: string
  tool_name: string
  risk_level: string
  status: string
  created_at: string
}

/** 一次 LLM 请求的用量与审计摘要（审计页的请求列表行）。 */
export interface AgentRequestSummary {
  id: string
  session_id: string
  session_title?: string
  run_id: string
  purpose: string
  provider_key?: string
  model_name: string
  connector_id?: string
  input_tokens: number
  output_tokens: number
  cached_tokens: number
  cache_creation_tokens?: number
  reasoning_tokens: number
  duration_ms?: number | null
  first_token_ms?: number | null
  streamed: boolean
  status: string
  error_class?: string
  client_ip?: string
  estimated_cost?: string
  cost_estimated?: boolean
  request_started_at?: string
  request_finished_at?: string
  created_at: string
  request_id?: string
  has_request_body?: boolean
  has_response_body?: boolean
  has_audit?: boolean
  audit_complete?: boolean
  request_bytes?: number
  response_bytes?: number
  stored_bytes?: number
  shared_bytes?: number
  retention_expires_at?: string
}

/** 一次 LLM 请求列表查询参数。 */
export interface AgentActivityQueryParams {
  purpose?: string
  provider_key?: string
  session_id?: string
  status?: string
  model_name?: string
  search?: string
  audit_only?: boolean
  currentPage?: number
  pageSize?: number
}

/** 分页 LLM 请求列表响应。 */
export interface AgentActivityListResponse {
  list: AgentRequestSummary[]
  maxPage: number
  currentPage: number
  total: number
}

/** 单模型汇总项。 */
export interface AgentUsageModelSummary {
  model_name: string
  requests: number
  input_tokens: number
  output_tokens: number
  cached_tokens?: number
  cost: number
}

/** 近 N 天用量与审计存储汇总。 */
export interface AgentUsageSummary {
  requests: number
  input_tokens: number
  output_tokens: number
  cached_tokens: number
  reasoning_tokens: number
  duration_ms: number
  stored_bytes: number
  shared_bytes: number
  with_audit: number
  cost: number
  by_model: AgentUsageModelSummary[]
}

/** 正文读取状态。 */
export type AgentAuditBodyStatus = 'ok' | 'placeholder' | 'missing_or_expired'

/** 关联工具调用与审批事件。 */
export interface AgentActivityEvent {
  id: string
  call_id: string
  tool_name: string
  operation_id: string
  risk_level: string
  status: string
  source_plugin_id: string
  error_message: string
  args_redacted: unknown
  approval: {
    id: string
    status: string
    otp_verified: boolean
    reason: string
    decision_at: string
  } | null
  created_at: string
}

/** 所属会话累计统计。 */
export interface AgentAuditSessionStats {
  request_count: number
  input_tokens: number
  output_tokens: number
  cached_tokens: number
  reasoning_tokens: number
  duration_ms: number
  cost: number
  stored_bytes: number
  shared_bytes: number
  request_bytes: number
  response_bytes: number
}

/** 单次 LLM 请求的完整审计对话详情。 */
export interface AgentAuditConversationDetail {
  activity: AgentRequestSummary
  audit: {
    request_id: string
    request_hash: string
    response_hash: string
    request_blocks: string[]
    response_blocks: string[]
    request_bytes: number
    response_bytes: number
    stored_bytes: number
    shared_bytes: number
    complete: boolean
    has_request_body: boolean
    has_response_body: boolean
    retention_expires_at: string
  }
  request_body: unknown[]
  request_body_status: AgentAuditBodyStatus
  response_body: unknown[]
  response_body_status: AgentAuditBodyStatus
  session_stats: AgentAuditSessionStats | null
  events: AgentActivityEvent[]
}

/** 一次 LLM 请求的审计正文投影。 */
export interface AgentRequestBody {
  side: 'request' | 'response'
  blocks: unknown[]
  complete: boolean
  original_bytes: number
  retention_expires_at: string
}

/** 作用域：个人或全局。 */
export type AgentConfigScope = 'user' | 'global'

/**
 * 统一的响应解包。
 *
 * 宿主信封是 `{ code, msg, data }`；`code` 非 0 视为业务失败，
 * 抛出带后端消息的错误，让调用方 catch 后直接展示。
 *
 * @param payload 响应体。
 * @param fallbackMessage 后端没给消息时的兜底文案。
 * @returns 解包后的业务载荷。
 */
function unwrapEnvelope<T>(payload: unknown, fallbackMessage: string): T {
  if (payload && typeof payload === 'object') {
    const envelope = payload as { code?: unknown; msg?: unknown; message?: unknown; data?: unknown }
    const code = envelope.code
    if (typeof code === 'number' && code !== 0) {
      throw new Error(String(envelope.msg || envelope.message || fallbackMessage))
    }
    if ('data' in envelope) return (envelope.data ?? {}) as T
  }
  return (payload ?? {}) as T
}

function base(apiBase: string): string {
  return String(apiBase || '').replace(/\/$/, '')
}

/**
 * 列出供应商。
 *
 * @param apiBase 接口前缀。
 * @param fallbackMessage 失败兜底文案。
 * @returns 供应商列表。
 */
export async function listAgentProviders(apiBase: string, fallbackMessage: string): Promise<AgentProviderRecord[]> {
  const response = await http.get<unknown>(`${base(apiBase)}/providers`)
  const data = unwrapEnvelope<{ list?: AgentProviderRecord[] }>(response.data, fallbackMessage)
  return Array.isArray(data.list) ? data.list : []
}

/**
 * 新建供应商。
 *
 * @param apiBase 接口前缀。
 * @param payload 请求体（含幂等键）。
 * @param fallbackMessage 失败兜底文案。
 */
export async function createAgentProvider(
  apiBase: string,
  payload: Record<string, unknown>,
  fallbackMessage: string,
): Promise<void> {
  const response = await http.post<unknown>(`${base(apiBase)}/providers`, payload)
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/**
 * 更新供应商。
 *
 * @param apiBase 接口前缀。
 * @param providerId 供应商 ID。
 * @param payload 请求体（含 expected_version）。
 * @param fallbackMessage 失败兜底文案。
 */
export async function updateAgentProvider(
  apiBase: string,
  providerId: string,
  payload: Record<string, unknown>,
  fallbackMessage: string,
): Promise<void> {
  const response = await http.put<unknown>(`${base(apiBase)}/providers/${providerId}`, payload)
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/**
 * 测试供应商连通性。
 *
 * @param apiBase 接口前缀。
 * @param providerId 供应商 ID。
 * @param fallbackMessage 失败兜底文案。
 */
export async function testAgentProvider(
  apiBase: string,
  providerId: string,
  fallbackMessage: string,
): Promise<void> {
  const response = await http.post<unknown>(`${base(apiBase)}/providers/${providerId}/test`)
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/** 表单探测结果：连通性 + 上游模型清单。 */
export interface AgentProviderProbeResult {
  ok?: boolean
  message?: string
  models?: AgentProviderModel[]
}

/**
 * 用表单当前值做真实探测并带回上游模型清单。
 *
 * 服务编辑弹窗里的「测试连接」（未保存也能测）与「获取模型列表」。
 *
 * @param apiBase 接口前缀。
 * @param payload 表单当前值；api_key 留空时后端回退到已保存凭据。
 * @param fallbackMessage 失败兜底文案。
 * @returns 探测结果（含上游返回的模型清单）。
 */
export async function testAgentProviderConfig(
  apiBase: string,
  payload: { base_url: string; endpoint_type?: string; api_key?: string; provider_key?: string },
  fallbackMessage: string,
): Promise<AgentProviderProbeResult> {
  const response = await http.post<unknown>(`${base(apiBase)}/providers/test-config`, payload)
  return unwrapEnvelope<AgentProviderProbeResult>(response.data, fallbackMessage)
}

/**
 * 删除供应商。
 *
 * @param apiBase 接口前缀。
 * @param providerId 供应商 ID。
 * @param expectedVersion 乐观锁版本。
 * @param fallbackMessage 失败兜底文案。
 */
export async function deleteAgentProvider(
  apiBase: string,
  providerId: string,
  expectedVersion: number,
  fallbackMessage: string,
): Promise<void> {
  const response = await http.delete<unknown>(`${base(apiBase)}/providers/${providerId}`, {
    data: { expected_version: expectedVersion },
  })
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/**
 * 列出 Skill。
 *
 * @param apiBase 接口前缀。
 * @param scope 作用域。
 * @param fallbackMessage 失败兜底文案。
 * @returns Skill 列表。
 */
export async function listAgentSkills(
  apiBase: string,
  scope: AgentConfigScope,
  fallbackMessage: string,
): Promise<AgentSkillRecord[]> {
  const response = await http.get<unknown>(`${base(apiBase)}/skills/manage`, { params: { scope } })
  const data = unwrapEnvelope<{ list?: AgentSkillRecord[] }>(response.data, fallbackMessage)
  return Array.isArray(data.list) ? data.list : []
}

/** 列出当前用户有权使用的启用技能，供输入区提及与命令选择。 */
export async function listAgentAvailableSkills(apiBase: string): Promise<AgentSkillRecord[]> {
  const response = await http.get<unknown>(`${base(apiBase)}/skills`)
  const data = unwrapEnvelope<{ list?: AgentSkillRecord[] }>(response.data, '')
  return Array.isArray(data.list) ? data.list.filter((item) => item.enabled !== false) : []
}

/**
 * 保存 Skill（新建或覆盖）。
 *
 * @param apiBase 接口前缀。
 * @param editingId 编辑中的 ID；空表示新建。
 * @param payload 请求体。
 * @param fallbackMessage 失败兜底文案。
 */
export async function saveAgentSkill(
  apiBase: string,
  editingId: number | null,
  payload: Record<string, unknown>,
  fallbackMessage: string,
): Promise<void> {
  const url = editingId
    ? `${base(apiBase)}/skills/manage/${editingId}`
    : `${base(apiBase)}/skills/manage`
  const response = editingId
    ? await http.put<unknown>(url, payload)
    : await http.post<unknown>(url, payload)
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/**
 * 删除 Skill。
 *
 * @param apiBase 接口前缀。
 * @param skillId Skill ID。
 * @param fallbackMessage 失败兜底文案。
 */
/**
 * 删除 Skill。
 *
 * 后端要求带乐观锁版本（`AgentSkillUpdateSerializer.expected_version`），
 * 不带会被判 400 —— 这也是"删除别人的改动"的保护。
 *
 * @param apiBase 接口前缀。
 * @param skillId 技能 ID。
 * @param expectedVersion 客户端持有的版本号。
 * @param fallbackMessage 失败兜底文案。
 */
export async function deleteAgentSkill(
  apiBase: string,
  skillId: number,
  expectedVersion: number,
  fallbackMessage: string,
): Promise<void> {
  const response = await http.delete<unknown>(`${base(apiBase)}/skills/manage/${skillId}`, {
    data: { expected_version: expectedVersion },
  })
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/** 安装任务载荷（skill / mcp 通用）。 */
export interface AgentExtensionInstallPayload {
  kind: 'skill' | 'mcp'
  source_url: string
  key: string
  display_name: string
  idempotency_key: string
}

/** 安装任务记录（状态机投影）。 */
export interface AgentExtensionInstallRecord {
  id: string
  scope: string
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  payload: AgentExtensionInstallPayload
  result: Record<string, unknown>
  error_message: string
  created_at?: string
  updated_at?: string
  version?: number
}

/**
 * 提交个人扩展安装任务。
 *
 * @param apiBase 接口前缀。
 * @param payload 安装载荷。
 * @param fallbackMessage 失败兜底文案。
 * @returns 创建（或幂等返回）的任务记录。
 */
export async function createAgentExtensionInstall(
  apiBase: string,
  payload: AgentExtensionInstallPayload,
  fallbackMessage: string,
): Promise<AgentExtensionInstallRecord> {
  const response = await http.post<unknown>(`${base(apiBase)}/extension-installs`, payload)
  return unwrapEnvelope<AgentExtensionInstallRecord>(response.data, fallbackMessage)
}

/**
 * 列出本人安装任务。
 *
 * @param apiBase 接口前缀。
 * @param fallbackMessage 失败兜底文案。
 * @param signal 可中止的查询信号。
 * @returns 任务记录列表。
 */
export async function listAgentExtensionInstalls(
  apiBase: string,
  fallbackMessage: string,
  signal?: AbortSignal,
): Promise<AgentExtensionInstallRecord[]> {
  const response = await http.get<unknown>(`${base(apiBase)}/extension-installs`, { signal })
  const data = unwrapEnvelope<{ list?: AgentExtensionInstallRecord[] }>(response.data, fallbackMessage)
  return Array.isArray(data.list) ? data.list : []
}

/**
 * 取消未结束的安装任务。
 *
 * @param apiBase 接口前缀。
 * @param jobId 任务主键。
 * @param fallbackMessage 失败兜底文案。
 */
export async function cancelAgentExtensionInstall(
  apiBase: string,
  jobId: string,
  fallbackMessage: string,
): Promise<void> {
  const response = await http.delete<unknown>(`${base(apiBase)}/extension-installs/${jobId}`)
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/**
 * 列出 MCP 服务器。
 *
 * @param apiBase 接口前缀。
 * @param scope 作用域。
 * @param fallbackMessage 失败兜底文案。
 * @returns MCP 服务器列表。
 */
export async function listAgentMcpServers(
  apiBase: string,
  scope: AgentConfigScope,
  fallbackMessage: string,
): Promise<AgentMcpServerRecord[]> {
  const response = await http.get<unknown>(`${base(apiBase)}/mcp/servers`, { params: { scope } })
  const data = unwrapEnvelope<{ list?: AgentMcpServerRecord[] }>(response.data, fallbackMessage)
  return Array.isArray(data.list) ? data.list : []
}

/**
 * 保存 MCP 服务器（新建或覆盖）。
 *
 * @param apiBase 接口前缀。
 * @param editingId 编辑中的 ID；空表示新建。
 * @param payload 请求体。
 * @param fallbackMessage 失败兜底文案。
 */
export async function saveAgentMcpServer(
  apiBase: string,
  editingId: number | null,
  payload: Record<string, unknown>,
  fallbackMessage: string,
): Promise<void> {
  const url = editingId
    ? `${base(apiBase)}/mcp/servers/${editingId}`
    : `${base(apiBase)}/mcp/servers`
  const response = editingId
    ? await http.put<unknown>(url, payload)
    : await http.post<unknown>(url, payload)
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/**
 * 删除 MCP 服务器。
 *
 * @param apiBase 接口前缀。
 * @param serverId 服务器 ID。
 * @param fallbackMessage 失败兜底文案。
 */
/**
 * 删除 MCP 连接。
 *
 * 后端要求带乐观锁版本（`AgentMcpUpdateSerializer.expected_version`）。
 *
 * @param apiBase 接口前缀。
 * @param serverId 连接 ID。
 * @param expectedVersion 客户端持有的版本号。
 * @param fallbackMessage 失败兜底文案。
 */
export async function deleteAgentMcpServer(
  apiBase: string,
  serverId: number,
  expectedVersion: number,
  fallbackMessage: string,
): Promise<void> {
  const response = await http.delete<unknown>(`${base(apiBase)}/mcp/servers/${serverId}`, {
    data: { expected_version: expectedVersion },
  })
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/** 一条供应商/模型使用授权（角色级）。 */
export interface AgentModelGrantRecord {
  id: string
  role_id: string
  role_key: string
  role_name: string
  provider_key: string
  model_name: string
  created_at?: string
}

/** 授权管理接口的候选数据（角色与启用中的供应商）。 */
export interface AgentModelGrantCatalog {
  list: AgentModelGrantRecord[]
  roles: Array<{ id: string; key: string; name: string }>
  providers: Array<{ provider_key: string; display_name: string }>
}

/**
 * 读取供应商/模型授权清单与候选数据。
 *
 * @param apiBase 接口前缀。
 * @param fallbackMessage 失败兜底文案。
 */
export async function listAgentModelGrants(
  apiBase: string,
  fallbackMessage: string,
): Promise<AgentModelGrantCatalog> {
  const response = await http.get<unknown>(`${base(apiBase)}/model-grants`)
  const data = unwrapEnvelope<Partial<AgentModelGrantCatalog>>(response.data, fallbackMessage)
  return {
    list: Array.isArray(data.list) ? data.list : [],
    roles: Array.isArray(data.roles) ? data.roles : [],
    providers: Array.isArray(data.providers) ? data.providers : [],
  }
}

/**
 * 创建供应商/模型授权（同角色 + 供应商 + 模型重复提交幂等返回既有记录）。
 *
 * @param apiBase 接口前缀。
 * @param payload 角色与供应商/模型。
 * @param fallbackMessage 失败兜底文案。
 */
export async function createAgentModelGrant(
  apiBase: string,
  payload: { role_id: string; provider_key: string; model_name?: string; idempotency_key?: string },
  fallbackMessage: string,
): Promise<void> {
  const response = await http.post<unknown>(`${base(apiBase)}/model-grants`, payload)
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/**
 * 删除一条授权。
 *
 * @param apiBase 接口前缀。
 * @param grantId 授权记录 ID。
 * @param fallbackMessage 失败兜底文案。
 */
export async function deleteAgentModelGrant(
  apiBase: string,
  grantId: string,
  fallbackMessage: string,
): Promise<void> {
  const response = await http.delete<unknown>(`${base(apiBase)}/model-grants/${grantId}`)
  unwrapEnvelope<unknown>(response.data, fallbackMessage)
}

/**
 * 列出审计会话。
 *
 * @param apiBase 接口前缀。
 * @param fallbackMessage 失败兜底文案。
 * @returns 审计会话列表。
 */
export async function listAgentAuditSessions(
  apiBase: string,
  fallbackMessage: string,
): Promise<AgentAuditSession[]> {
  const response = await http.get<unknown>(`${base(apiBase)}/audits`)
  const data = unwrapEnvelope<{ list?: AgentAuditSession[] }>(response.data, fallbackMessage)
  return Array.isArray(data.list) ? data.list : []
}

/**
 * 列出某会话的审计明细。
 *
 * @param apiBase 接口前缀。
 * @param sessionId 会话 ID。
 * @param fallbackMessage 失败兜底文案。
 * @returns 审计明细列表。
 */
export async function listAgentAuditDetails(
  apiBase: string,
  sessionId: string,
  fallbackMessage: string,
): Promise<AgentAuditDetail[]> {
  const response = await http.get<unknown>(
    `${base(apiBase)}/sessions/${encodeURIComponent(sessionId)}/audits`,
  )
  const data = unwrapEnvelope<{ list?: AgentAuditDetail[] }>(response.data, fallbackMessage)
  return Array.isArray(data.list) ? data.list : []
}

/**
 * 读取 LLM 请求审计明细分页列表。
 *
 * @param apiBase 接口前缀。
 * @param params 查询参数（搜索、状态、用途、仅含正文、分页）。
 * @param fallbackMessage 失败兜底文案。
 * @returns 分页请求列表及总数信息。
 */
export async function listActivities(
  apiBase: string,
  params: AgentActivityQueryParams,
  fallbackMessage: string,
): Promise<AgentActivityListResponse> {
  const query: Record<string, string | number | boolean> = {
    currentPage: params.currentPage || 1,
    pageSize: params.pageSize || 20,
  }
  if (params.purpose) query.purpose = params.purpose
  if (params.provider_key) query.provider_key = params.provider_key
  if (params.session_id) query.session_id = params.session_id
  if (params.status) query.status = params.status
  if (params.model_name) query.model_name = params.model_name
  if (params.search && params.search.trim()) query.search = params.search.trim()
  if (params.audit_only) query.audit_only = true

  const response = await http.get<unknown>(`${base(apiBase)}/usage/activities`, { params: query })
  const data = unwrapEnvelope<Partial<AgentActivityListResponse>>(response.data, fallbackMessage)
  return {
    list: Array.isArray(data.list) ? data.list : [],
    maxPage: Number(data.maxPage || 1),
    currentPage: Number(data.currentPage || params.currentPage || 1),
    total: Number(data.total || 0),
  }
}

/**
 * 读取近 N 天用量与审计存储汇总。
 *
 * @param apiBase 接口前缀。
 * @param days 天数（1..365）。
 * @param fallbackMessage 失败兜底文案。
 * @returns 汇总统计。
 */
export async function fetchUsageSummary(
  apiBase: string,
  days: number,
  fallbackMessage: string,
): Promise<AgentUsageSummary> {
  const response = await http.get<unknown>(`${base(apiBase)}/usage/summary`, {
    params: { days },
  })
  const data = unwrapEnvelope<Partial<AgentUsageSummary>>(response.data, fallbackMessage)
  return {
    requests: Number(data.requests || 0),
    input_tokens: Number(data.input_tokens || 0),
    output_tokens: Number(data.output_tokens || 0),
    cached_tokens: Number(data.cached_tokens || 0),
    reasoning_tokens: Number(data.reasoning_tokens || 0),
    duration_ms: Number(data.duration_ms || 0),
    stored_bytes: Number(data.stored_bytes || 0),
    shared_bytes: Number(data.shared_bytes || 0),
    with_audit: Number(data.with_audit || 0),
    cost: Number(data.cost || 0),
    by_model: Array.isArray(data.by_model) ? data.by_model : [],
  }
}

/**
 * 读取单次 LLM 请求的完整审计对话详情（元数据 + 双方正文 + 工具审批事件）。
 *
 * @param apiBase 接口前缀。
 * @param activityId 用量活动行 ID。
 * @param fallbackMessage 失败兜底文案。
 * @returns 完整审计对话详情；即使正文缺失也不会因为子正文 404 而中断页面。
 */
export async function fetchActivityDetail(
  apiBase: string,
  activityId: string,
  fallbackMessage: string,
): Promise<AgentAuditConversationDetail> {
  const response = await http.get<unknown>(
    `${base(apiBase)}/usage/activities/${encodeURIComponent(activityId)}`,
  )
  return unwrapEnvelope<AgentAuditConversationDetail>(response.data, fallbackMessage)
}

/**
 * 列出某会话发出的 LLM 请求（用量明细）。
 *
 * 审计页要能回答"这次对话到底把什么发给了模型"，而请求正文是逐条存在
 * 对象存储里的：先在这里列出请求，再按需取正文，避免列表接口拖着正文跑。
 *
 * @param apiBase 接口前缀。
 * @param sessionId 会话 ID。
 * @param fallbackMessage 失败兜底文案。
 * @returns 请求列表（含 id、模型、token 与时间）。
 */
export async function listSessionRequests(
  apiBase: string,
  sessionId: string,
  fallbackMessage: string,
): Promise<AgentRequestSummary[]> {
  const data = await listActivities(apiBase, { session_id: sessionId, pageSize: 100 }, fallbackMessage)
  return data.list
}

/**
 * 读取一次 LLM 请求的审计正文。
 *
 * @param apiBase 接口前缀。
 * @param activityId 用量行 ID。
 * @param side request 或 response。
 * @param fallbackMessage 失败兜底文案。
 * @returns 正文投影；未落块（占位记录或已过期）时抛错，由调用方提示。
 */
export async function fetchRequestBody(
  apiBase: string,
  activityId: string,
  side: 'request' | 'response',
  fallbackMessage: string,
): Promise<AgentRequestBody> {
  const response = await http.get<unknown>(
    `${base(apiBase)}/usage/activities/${encodeURIComponent(activityId)}/body`,
    { params: { side } },
  )
  return unwrapEnvelope<AgentRequestBody>(response.data, fallbackMessage)
}

/** 个性化设置载荷（后端 `agent_user_preference` 字段形态；每用户一行：回答风格 + 悬浮按钮等界面偏好）。 */
export interface AgentUserPreferences {
  /** 基础风格和语气：default / professional / friendly / blunt / whimsical / efficient / sarcastic。 */
  base_style: string
  /** 亲切程度：default / enhanced / reduced。 */
  warmth: string
  /** 热情程度：default / enhanced / reduced。 */
  enthusiasm: string
  /** 表情符号：default / enhanced / reduced。 */
  emoji_usage: string
  /** 可视化回答：default / enhanced / reduced。 */
  visual_answers: string
  /** 标题和列表：default / concise。 */
  headers_lists: string
  /** 自定义指令（持续生效，最长 2000 字）。 */
  custom_instructions: string
  /** 是否显示全局悬浮聊天入口。 */
  show_dock: boolean
}

/**
 * 读取当前用户的个性化设置。
 *
 * @param apiBase 接口前缀。
 * @returns 完整偏好载荷；首次访问由后端自动建立默认行。
 */
export async function getAgentUserPreferences(apiBase: string): Promise<AgentUserPreferences> {
  const response = await http.get<unknown>(`${base(apiBase)}/user-preferences`)
  return unwrapEnvelope<AgentUserPreferences>(response.data, '')
}

export interface McpDiscovery {
  job_id: string
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  tools: Array<{ name: string; description: string; input_schema: Record<string, unknown> }>
  error: string
}

export async function discoverMcpTools(apiBase: string, serverId: number, version: number, fallback: string) {
  const response = await http.post<unknown>(`${base(apiBase)}/mcp/servers/${serverId}/discovery`, {
    expected_version: version, request_id: crypto.randomUUID(),
  })
  return unwrapEnvelope<McpDiscovery>(response.data, fallback)
}

export async function readMcpDiscovery(apiBase: string, serverId: number, jobId: string, signal: AbortSignal, fallback: string) {
  const response = await http.get<unknown>(`${base(apiBase)}/mcp/servers/${serverId}/discovery`, {
    params: { job_id: jobId }, signal,
  })
  return unwrapEnvelope<McpDiscovery>(response.data, fallback)
}

/**
 * 全量保存当前用户的个性化设置（PUT 语义：所有字段必填）。
 *
 * @param apiBase 接口前缀。
 * @param payload 完整偏好载荷。
 * @returns 保存后的完整偏好载荷。
 */
export async function saveAgentUserPreferences(
  apiBase: string,
  payload: AgentUserPreferences,
): Promise<AgentUserPreferences> {
  const response = await http.put<unknown>(`${base(apiBase)}/user-preferences`, payload)
  return unwrapEnvelope<AgentUserPreferences>(response.data, '')
}
