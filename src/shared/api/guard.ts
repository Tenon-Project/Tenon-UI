/**
 * Guard 审批与操作确认 API。
 *
 * 对接 `/api/guard/*`。仅做请求与类型，不导入 UI 组件。
 */
import axios from '@/shared/api/http'
import type { AxiosRequestConfig } from 'axios'

const guardConfirmationRequest: AxiosRequestConfig & { suppressErrorToast: boolean } = { suppressErrorToast: true }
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

export interface GuardPreviewHeadline {
  action: string
  object_kind: string
  count?: number | null
  object_label?: string | null
}

export type GuardPreviewBlock =
  // v2 blocks
  | {
      type: 'targets'
      kind: string
      total: number
      items: Array<{
        id: string
        label: string
        status?: 'online' | 'offline' | 'unknown' | string
        note?: string
      }>
    }
  | {
      type: 'code'
      code: string
      language?: string
      danger_spans?: Array<{ start: number; end: number; reason: string }>
    }
  | {
      type: 'files'
      items: Array<{
        name: string
        size?: number
        dest_path?: string
        overwrite?: boolean
        sha256_short?: string
      }>
    }
  | {
      type: 'plan'
      strategy?: string
      steps: Array<{
        label: string
        detail?: string
        at?: string | null
        batch?: number | null
      }>
    }
  | {
      type: 'diff'
      before: string
      after: string
    }
  | {
      type: 'impact'
      reversible: boolean
      undo_window_s?: number | null
      factors: Array<{
        label_key: string
        risk: GuardRisk
        detail?: string
      }>
    }
  | {
      type: 'key_values'
      items: Array<[string, string]>
      redacted_keys?: string[]
    }
  | {
      type: 'tool_args'
      tool_name: string
      tool_title?: string
      rationale?: string
      args: Array<{
        key: string
        value: string
        redacted?: boolean
      }>
    }
  // v1 legacy blocks（兼容历史已持久化的 preview）
  | { type: 'summary'; text: string }
  | { type: 'resources'; kind: string; items: string[] }
  | { type: 'dry_run'; ok: boolean; output: string }
  | { type: 'risk'; risk: GuardRisk; message: string }
  | { type: 'link'; label: string; url: string }

export interface GuardPreviewBundle {
  version?: number
  headline?: GuardPreviewHeadline | null
  blocks: GuardPreviewBlock[]
}

export interface GuardPluginCardUiMeta {
  plugin_id: string
  kind_id: string
}

export interface GuardPluginCardUiPayload {
  kind_id: string
  plugin_id: string
  srcdoc: string
  sha256: string
}

/** Methods are selected by the server for this exact challenge, not by enrollment availability. */
export interface GuardStepUpInfo {
  step_up_methods?: string[]
  step_up_enrollment_required?: boolean
  step_up_password_token?: string | null
}

export interface GuardConfirmPayload {
  phrase?: string
  step_up_code?: string
  step_up_method?: string
  step_up_encrypted_password?: string
  trust_seconds?: number
}

export interface GuardPreflightResult extends GuardStepUpInfo {
  outcome: GuardOutcome
  kind_id?: string
  risk: GuardRisk
  risk_explanations: GuardRiskFinding[]
  confirm_strength: GuardConfirmStrength | null
  confirm_phrase?: string | null
  step_up_required: boolean
  cooldown_seconds: number
  challenge_id: string
  payload_hash: string
  grant_hit: string | null
  grantable?: { lifetimes: string[]; scope_label?: string } | null
  degraded_from: GuardOutcome | null
  preview: GuardPreviewBundle | null
  plugin_card_ui?: GuardPluginCardUiMeta | null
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
    user_name?: string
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
  requester_name?: string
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
  preview?: GuardPreviewBundle | null
  plugin_card_ui?: GuardPluginCardUiMeta | null
  payload?: Record<string, unknown>
  policy_snapshot?: Record<string, unknown>
  result?: Record<string, unknown>
  break_glass_by?: number | null
  comments?: Array<{ id: string; author_id: number; author_name?: string; body: string; created_at: string }>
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
  challenge_expires_at?: string | null
  can_cancel?: boolean
  can_reissue?: boolean
  result: Record<string, unknown>
  preview: GuardPreviewBundle | null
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
  personal_approval_force_mfa: boolean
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

/** 重新读取本人待确认挑战实际允许的验证方式。 */
export async function guardConfirmStepUpInfo(challengeId: string): Promise<GuardStepUpInfo> {
  const res = await axios.get(apiGuardPath(`/confirm/${challengeId}`), guardConfirmationRequest)
  return unwrap<GuardStepUpInfo>(res)
}

/** 确认挑战。 */
export async function guardConfirm(
  challengeId: string,
  payload: GuardConfirmPayload,
): Promise<GuardReceipt> {
  const res = await axios.post(apiGuardPath(`/confirm/${challengeId}`), payload, guardConfirmationRequest)
  return unwrap<GuardReceipt>(res)
}

/** 我的确认记录。 */
export async function guardConfirmations(params: { page?: number; pageSize?: number } = {}, signal?: AbortSignal) {
  const res = await axios.get(apiGuardPath('/confirmations'), { params, signal })
  return unwrap<{ items: GuardConfirmationItem[]; total: number; page: number; page_size: number }>(res)
}

/** 取消冷静期内的确认。 */
export async function guardCancelConfirmation(id: string): Promise<void> {
  await axios.post(apiGuardPath(`/confirmations/${id}/cancel`))
}

/** 为处于待确认状态的异步确认重新签发一次性离线确认链接（U-13）。 */
export async function guardReissueConfirmationLink(
  id: string,
  signal?: AbortSignal,
): Promise<{ ticket: string; url: string; expires_in_seconds: number }> {
  const res = await axios.post(apiGuardPath(`/confirmations/${id}/reissue-link`), undefined, { ...guardConfirmationRequest, signal })
  return unwrap<{ ticket: string; url: string; expires_in_seconds: number }>(res)
}

/** 审批列表。 */
export async function guardRequests(params: {
  box: 'inbox' | 'mine' | 'done' | 'review' | 'history'
  page?: number
  pageSize?: number
}, signal?: AbortSignal): Promise<GuardRequestPage> {
  const res = await axios.get(apiGuardPath('/requests'), { params, signal })
  return unwrap<GuardRequestPage>(res)
}

/** 审批详情。 */
export async function guardRequestDetail(id: string, signal?: AbortSignal): Promise<GuardRequestItem> {
  const res = await axios.get(apiGuardPath(`/requests/${id}`), { signal })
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
export async function guardGrants(signal?: AbortSignal): Promise<GuardGrantItem[]> {
  const res = await axios.get(apiGuardPath('/grants'), { signal })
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
export async function guardActInfo(ticket: string): Promise<GuardStepUpInfo & {
  id: string
  kind_id: string
  summary: string
  risk: GuardRisk
  strength: GuardConfirmStrength
  step_up_required: boolean
  cooldown_seconds?: number
  confirmation_phrase?: string
  preview: GuardPreviewBundle | null
  plugin_card_ui?: GuardPluginCardUiMeta | null
  payload_hash: string
}> {
  const res = await axios.get(apiGuardPath(`/act/${ticket}`), guardConfirmationRequest)
  return unwrap(res)
}

/** 获取插件自定义 Guard 确认卡片载体（srcdoc 与摘要）。 */
export async function guardPluginCardUi(
  kindId: string,
  signal?: AbortSignal,
): Promise<GuardPluginCardUiPayload> {
  const res = await axios.get(apiGuardPath('/plugin-card'), {
    params: { kind_id: kindId },
    signal,
  })
  return unwrap<GuardPluginCardUiPayload>(res)
}

/** 离线确认提交。 */
export async function guardActConfirm(
  ticket: string,
  payload: GuardConfirmPayload,
): Promise<GuardReceipt> {
  const res = await axios.post(apiGuardPath(`/act/${ticket}`), payload, guardConfirmationRequest)
  return unwrap<GuardReceipt>(res)
}
