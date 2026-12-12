/**
 * Guard 审批与操作确认 API。
 *
 * 对接 `/api/guard/*`。仅做请求与类型，不导入 UI 组件。
 */
import axios from '@/shared/api/http'
import { apiGuardPath } from '@/shared/api/paths'

export type GuardOutcome = 'pass' | 'confirm' | 'approval' | 'deny'
export type GuardConfirmStrength = 'none' | 'click' | 'type_phrase' | 'step_up'
export type GuardRisk = 0 | 1 | 2 | 3 | 4

export interface GuardScope {
  kind: string
  id: string
  parent?: GuardScope | null
}

export interface GuardRiskFinding {
  assessor_id: string
  risk: GuardRisk
  explanation: string
  categories: string[]
}

export interface GuardReceipt {
  guard_id: string
  kind_id: string
  payload_hash: string
  revision: number
  actor_user_id: number | null
  issued_at: string
  expires_at: string | null
  token: string
}

export interface GuardPreviewBlock {
  type: string
  [key: string]: unknown
}

export interface GuardPreflightResult {
  outcome: GuardOutcome
  risk: GuardRisk
  risk_explanations: GuardRiskFinding[]
  confirm_strength: GuardConfirmStrength | null
  step_up_required: boolean
  cooldown_seconds: number
  challenge_id: string
  payload_hash: string
  grant_hit: string | null
  degraded_from: GuardOutcome | null
  preview: { blocks: GuardPreviewBlock[] } | null
  receipt: GuardReceipt | null
}

export interface GuardStageItem {
  index: number
  status: string
  quorum: string
  required: number
  sources: Array<{ kind: string; value?: string }>
  votes: Array<{
    user_id: number
    decision: string
    note: string
    created_at: string
  }>
  assignments: Array<{
    user_id: number
    kind: string
    via_user_id: number | null
    hop: number
    active: boolean
  }>
  candidates: number[]
}

export interface GuardRequestItem {
  id: string
  kind_id: string
  kind_labels?: Record<string, string>
  requester_user_id: number | null
  scope_kind: string
  scope_id: string
  risk: GuardRisk
  revision: number
  payload_hash: string
  status: string
  current_stage: number
  summary: string
  created_at: string
  updated_at: string
  decided_at: string | null
  stages: GuardStageItem[]
  payload?: Record<string, unknown>
  policy_snapshot?: Record<string, unknown>
  result?: Record<string, unknown>
  break_glass_by?: number | null
  comments?: Array<{ id: string; author_id: number; body: string; created_at: string }>
  revisions?: Array<{
    revision: number
    payload_hash: string
    submitted_at: string
    note: string
  }>
}

export interface GuardRequestPage {
  items: GuardRequestItem[]
  total: number
  page: number
  page_size: number
}

export interface GuardConfirmationItem {
  id: string
  kind_id: string
  status: string
  risk: GuardRisk
  strength: GuardConfirmStrength
  mode: string
  summary: string
  payload_hash: string
  created_at: string
  confirmed_at: string | null
  cooldown_until: string | null
  can_cancel?: boolean
  result: Record<string, unknown>
  preview: { blocks: GuardPreviewBlock[] } | null
}

export interface GuardGrantItem {
  id: string
  kind_id: string
  scope_kind: string
  scope_id: string
  match_fingerprint: string
  grantee_user_id: number | null
  grantee_automation_ref: string
  lifetime: string
  expires_at: string | null
  max_risk: number
  hit_count: number
  created_at: string
}

export interface GuardPresetItem {
  id: string
  policies: Record<string, unknown>
}

export interface GuardPresetDiffRow {
  kind_id: string
  risk: number
  before: string
  after: string
}

export interface GuardRuntimeSettings {
  preset: string
  receipt_ttl_seconds: number
  challenge_ttl_seconds: number
  offline_ticket_ttl_seconds: number
  cooldown_default_seconds: number
  agent_risk_bump: boolean
  grant_suggest_threshold: number
  nudge_interval_minutes: number
  daily_digest_time: string
  approval_backend: string
  approval_backend_by_kind: Record<string, string>
  shell_danger_command_mode: 'off' | 'warn' | 'block' | 'ai'
  shell_ai_enabled: boolean
  shell_ai_connector: string
  shell_ai_model: string
  shell_ai_threshold: number
  shell_ai_timeout_s: number
}

export interface GuardVotePayload {
  decision: 'approve' | 'reject' | 'changes'
  note?: string
  step_up_code?: string
  step_up_method?: string
  trust_seconds?: number
  grant_lifetime?: string
  grant_max_risk?: number
}

function unwrap<T>(res: unknown): T {
  const body = (res ?? {}) as Record<string, unknown>
  if (!('data' in body)) return body as T
  const data = body.data
  if (data && typeof data === 'object' && 'status' in (data as Record<string, unknown>) && 'data' in (data as Record<string, unknown>)) {
    return ((data as Record<string, unknown>).data ?? {}) as T
  }
  return (data ?? {}) as T
}

/** 预检。 */
export async function guardPreflight(payload: {
  kind_id: string
  payload: Record<string, unknown>
  scope?: GuardScope | null
  declared_risk?: number
  reason?: string
}): Promise<GuardPreflightResult> {
  const res = await axios.post(apiGuardPath('/preflight'), payload)
  return unwrap<GuardPreflightResult>(res)
}

/** 确认挑战。 */
export async function guardConfirm(
  challengeId: string,
  payload: {
    phrase?: string
    step_up_code?: string
    step_up_method?: string
    trust_seconds?: number
  },
): Promise<GuardReceipt> {
  const res = await axios.post(apiGuardPath(`/confirm/${challengeId}`), payload)
  return unwrap<GuardReceipt>(res)
}

/** 我的确认记录。 */
export async function guardConfirmations(params: { page?: number; pageSize?: number } = {}) {
  const res = await axios.get(apiGuardPath('/confirmations'), { params })
  return unwrap<{ items: GuardConfirmationItem[]; total: number; page: number; page_size: number }>(res)
}

/** 取消冷静期内的确认。 */
export async function guardCancelConfirmation(id: string): Promise<void> {
  await axios.post(apiGuardPath(`/confirmations/${id}/cancel`))
}

/** 审批列表。 */
export async function guardRequests(params: {
  box: 'inbox' | 'mine' | 'done' | 'review' | 'history'
  page?: number
  pageSize?: number
}): Promise<GuardRequestPage> {
  const res = await axios.get(apiGuardPath('/requests'), { params })
  return unwrap<GuardRequestPage>(res)
}

/** 审批详情。 */
export async function guardRequestDetail(id: string): Promise<GuardRequestItem> {
  const res = await axios.get(apiGuardPath(`/requests/${id}`))
  return unwrap<GuardRequestItem>(res)
}

/** 投票。 */
export async function guardVote(id: string, payload: GuardVotePayload): Promise<Record<string, unknown>> {
  const res = await axios.post(apiGuardPath(`/requests/${id}/vote`), payload)
  return unwrap<Record<string, unknown>>(res)
}

/** 批量投票。 */
export async function guardBatchVote(payload: GuardVotePayload & { request_ids: string[] }) {
  const res = await axios.post(apiGuardPath('/requests/batch-vote'), payload)
  return unwrap<{ items: Array<Record<string, unknown>> }>(res)
}

/** 评论。 */
export async function guardComment(id: string, body: string): Promise<void> {
  await axios.post(apiGuardPath(`/requests/${id}/comments`), { body })
}

/** 撤回。 */
export async function guardWithdraw(id: string): Promise<void> {
  await axios.post(apiGuardPath(`/requests/${id}/withdraw`))
}

/** 催办。 */
export async function guardNudge(id: string): Promise<void> {
  await axios.post(apiGuardPath(`/requests/${id}/nudge`))
}

/** 修订。 */
export async function guardRevise(id: string, payload: Record<string, unknown>, note = ''): Promise<void> {
  await axios.post(apiGuardPath(`/requests/${id}/revise`), { payload, note })
}

/** 转交。 */
export async function guardTransfer(id: string, toUserId: number, note = ''): Promise<void> {
  await axios.post(apiGuardPath(`/requests/${id}/transfer`), { to_user_id: toUserId, note })
}

/** 加签。 */
export async function guardCosign(id: string, userId: number): Promise<void> {
  await axios.post(apiGuardPath(`/requests/${id}/cosign`), { user_id: userId })
}

/** 紧急审批。 */
export async function guardBreakGlass(
  id: string,
  payload: { reason: string; step_up_code: string; step_up_method: string },
): Promise<void> {
  await axios.post(apiGuardPath(`/requests/${id}/break-glass`), payload)
}

/** 预授权列表。 */
export async function guardGrants(): Promise<GuardGrantItem[]> {
  const res = await axios.get(apiGuardPath('/grants'))
  return unwrap<{ items: GuardGrantItem[] }>(res).items ?? []
}

/** 撤销预授权。 */
export async function guardRevokeGrant(grantId: string): Promise<void> {
  await axios.delete(apiGuardPath('/grants'), { data: { grant_id: grantId } })
}

/** 预设列表。 */
export async function guardPresets(): Promise<{ current: string; items: GuardPresetItem[] }> {
  const res = await axios.get(apiGuardPath('/presets'))
  return unwrap<{ current: string; items: GuardPresetItem[] }>(res)
}

/** 预设切换差异。 */
export async function guardPresetDiff(preset: string): Promise<GuardPresetDiffRow[]> {
  const res = await axios.get(apiGuardPath(`/presets/${preset}/diff`))
  return unwrap<{ changes: GuardPresetDiffRow[] }>(res).changes ?? []
}

/** 应用预设。 */
export async function guardApplyPreset(
  preset: string,
  payload: { step_up_code: string; step_up_method: string },
): Promise<void> {
  await axios.post(apiGuardPath(`/presets/${preset}/apply`), payload)
}

/** 审批中心元信息（所有可访问中心的用户可读）。 */
export async function guardCenterMeta(): Promise<{ preset: string }> {
  const res = await axios.get(apiGuardPath('/center-meta'))
  return unwrap<{ preset: string }>(res)
}

/** 运行期设置。 */
export async function guardRuntimeSettings(): Promise<GuardRuntimeSettings> {
  const res = await axios.get(apiGuardPath('/settings'))
  return unwrap<GuardRuntimeSettings>(res)
}

/** 更新运行期设置。 */
export async function guardUpdateRuntimeSettings(
  payload: Partial<Omit<GuardRuntimeSettings, 'preset'>> & {
    step_up_code: string
    step_up_method: string
  },
): Promise<GuardRuntimeSettings> {
  const res = await axios.put(apiGuardPath('/settings'), payload)
  return unwrap<GuardRuntimeSettings>(res)
}

/** Guard 受控操作类型（策略覆盖编辑器选项）。 */
export interface GuardKindOption {
  id: string
  owner: string
  label_key: string
  scope_kind: string | null
  base_risk: GuardRisk
  undoable: boolean
  revisable: boolean
}

/** 策略覆盖记录。 */
export interface GuardPolicyOverride {
  id: string
  kind_id: string
  risk: GuardRisk
  scope_kind: string
  scope_id: string
  policy: Record<string, unknown>
  version: number
}

/** 策略覆盖列表与可选类型。 */
export async function guardPolicies(): Promise<{
  items: GuardPolicyOverride[]
  kinds: GuardKindOption[]
}> {
  const res = await axios.get(apiGuardPath('/policies'))
  return unwrap<{ items: GuardPolicyOverride[]; kinds: GuardKindOption[] }>(res)
}

/** 保存按类型×风险×范围的策略覆盖。 */
export async function guardSavePolicy(payload: {
  kind_id: string
  risk: number
  scope?: GuardScope | null
  policy: Record<string, unknown>
  step_up_code?: string
  step_up_method?: string
}): Promise<Record<string, unknown>> {
  const res = await axios.put(apiGuardPath('/policies'), payload)
  return unwrap<Record<string, unknown>>(res)
}

/** 离线确认票据信息。 */
export async function guardActInfo(ticket: string): Promise<{
  id: string
  kind_id: string
  summary: string
  risk: GuardRisk
  strength: GuardConfirmStrength
  step_up_required: boolean
  confirmation_phrase?: string
  preview: { blocks: GuardPreviewBlock[] } | null
  payload_hash: string
}> {
  const res = await axios.get(apiGuardPath(`/act/${ticket}`))
  return unwrap(res)
}

/** 离线确认提交。 */
export async function guardActConfirm(
  ticket: string,
  payload: { phrase?: string; step_up_code?: string; step_up_method?: string; trust_seconds?: number },
): Promise<GuardReceipt> {
  const res = await axios.post(apiGuardPath(`/act/${ticket}`), payload)
  return unwrap<GuardReceipt>(res)
}
