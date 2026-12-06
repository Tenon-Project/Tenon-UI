/**
 * 审批中心 API 模块。
 *
 * 对接宿主审批工作流 `/api/approval/*`（apps/core/approval/urls.py）。
 * 仅做请求/类型工作，禁止 import UI（dialog/toast/Vuetify）组件。
 */
import axios from '@/shared/api/http'
import { apiPath, apiAuthPath } from '@/shared/api/paths'

/** 审批状态枚举（与后端 ApprovalStatus 对齐；挂起后无限等待，无 expired 终态）。 */
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

/** 审批人处理记录。 */
export interface ApprovalReviewerRecord {
  reviewer_id: number
  approved: boolean | null
  note: string
  resolved_at: string | null
}

/** 审批请求（列表/详情同一结构，与后端 _request_to_dict 对齐）。 */
export interface ApprovalRequestItem {
  uuid: string
  subject_type: string
  subject_id: string
  requester_id: number
  status: ApprovalStatus
  reason: string
  danger_level: number
  danger_level_name: string
  required_reviewers: number
  self_approval_allowed: boolean
  requires_step_up: boolean
  operating_mode?: 'standard' | 'small_team' | 'solo_owner'
  step_up_allows_unbound?: boolean
  ai_risk_score: number | null
  ai_explanation: string
  ai_risk_categories: string[]
  detection_source: string
  created_at: string
  resolved_at: string | null
  resolved_by_id: number | null
  resolution_note: string
  pending_context?: Record<string, unknown>
  execution_task_uuid: string
  resumed_at: string | null
  reviewers: ApprovalReviewerRecord[]
}

/** 审批操作载荷（与后端 ApprovalActionSerializer 对齐）。 */
export interface ApprovalActionPayload {
  note?: string
  two_factor_code?: string
  two_factor_method?: string
  trust_seconds?: number
}

/** 二次验证方式（/api/auth/2fa/providers）。 */
export interface TwoFactorProvider {
  id: string
  name?: string
  order?: number
  enabled?: boolean
  [key: string]: unknown
}

/** 当前用户二次验证状态（/api/auth/2fa/state）。 */
export interface TwoFactorState {
  enabled: boolean
  bound?: boolean
  trust_remaining?: number
  [key: string]: unknown
}

function unwrapList<T>(res: { data?: T[] }): T[] {
  return Array.isArray(res?.data) ? res.data : []
}

/** 获取当前用户待处理的审批请求。 */
export async function fetchPendingApprovals(): Promise<ApprovalRequestItem[]> {
  const res = await axios.get(apiPath('/approval/requests/pending'))
  return unwrapList<ApprovalRequestItem>(res)
}

/** 审批通过（step-up 场景需携带二次验证码与方法）。 */
export async function approveApproval(uuid: string, payload: ApprovalActionPayload): Promise<unknown> {
  const res = await axios.post(apiPath(`/approval/requests/${uuid}/approve`), payload)
  return res?.data ?? res
}

/** 审批拒绝。 */
export async function rejectApproval(uuid: string, payload: ApprovalActionPayload): Promise<unknown> {
  const res = await axios.post(apiPath(`/approval/requests/${uuid}/reject`), payload)
  return res?.data ?? res
}

/** 当前用户二次验证状态（含信任窗剩余秒数）。 */
export async function fetchTwoFactorState(): Promise<TwoFactorState> {
  const res = await axios.get(apiAuthPath('/2fa/state'))
  return (res?.data ?? {}) as TwoFactorState
}

/** 可用的二次验证方式列表。 */
export async function fetchTwoFactorProviders(): Promise<TwoFactorProvider[]> {
  const res = await axios.get(apiAuthPath('/2fa/providers'))
  const list = res?.data?.list
  return Array.isArray(list) ? list : []
}
