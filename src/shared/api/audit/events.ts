/**
 * 统一审计事件 API 客户端。
 *
 * 列表走索引表 keyset 游标（`nextCursor`），详情/trace/资源时间线/operation
 * 读同一套渲染结果；导出改为异步任务 + 受控下载。
 */
import axios from "@/shared/api/http";
import { apiAuditPath } from "@/shared/api/paths";

/** 列表查询参数（与后端 AuditEventQuerySerializer 一一对应）。 */
export interface AuditEventQuery {
  cursor?: string
  pageSize?: number
  category?: string
  moduleId?: string
  actionId?: string
  severity?: string
  outcome?: string
  actorId?: string
  initiatorId?: string
  targetType?: string
  targetId?: string
  traceId?: string
  requestId?: string
  operationId?: string
  storageTier?: string
  start?: string
  end?: string
  search?: string
  withTotal?: boolean
}

/** 索引行（列表项）。 */
export interface AuditEventListItem {
  eventId: string
  storageTier: 'event' | 'stream'
  recordedAt: string
  occurredAt: string
  category: string
  moduleId: string
  actionId: string
  severity: string
  outcome: string
  actorKind?: string
  actorId?: string
  initiatorKind?: string
  initiatorId?: string
  targetType?: string
  targetId?: string
  traceId?: string
  requestId?: string
  operationId?: string | null
  isLegacy: boolean
  actionLabel?: string
  moduleLabel?: string
  message?: string
}

/** 游标分页结果。 */
export interface AuditEventPage {
  list: AuditEventListItem[]
  nextCursor?: string | null
  hasMore: boolean
  total?: number | null
  totalCapped?: boolean | null
}

/** 主体描述。 */
export interface AuditActorView {
  kind: string
  id: string
  snapshot?: Record<string, unknown>
}

/** 资源关联视图。 */
export interface AuditResourceLinkView {
  resourceType: string
  resourceId: string
  relation: string
  snapshot?: Record<string, unknown>
}

/** 链路信息。 */
export interface AuditTraceView {
  traceId: string
  spanId?: string
  parentSpanId?: string
  requestId?: string
  operationId?: string | null
}

/** 事件详情（渲染后）。 */
export interface AuditEventDetail {
  eventId: string
  storageTier: 'event' | 'stream'
  actionLabel: string
  moduleLabel: string
  message: string
  messageKey?: string
  messageParams?: Record<string, unknown>
  category: string
  actionId: string
  moduleId: string
  severity: string
  outcome: string
  phase?: string
  reasonCode?: string
  occurredAt?: string
  recordedAt?: string
  actor: AuditActorView
  initiator?: AuditActorView
  source?: AuditActorView
  actorChain?: AuditActorView[]
  target?: { type: string; id: string; snapshot?: Record<string, unknown> }
  resources?: AuditResourceLinkView[]
  payload?: Record<string, unknown>
  changes?: Record<string, unknown> | null
  trace: AuditTraceView
  isLegacy: boolean
  legacyText?: string
  // best_effort 流特有字段
  streamKind?: string
}

/** 导出任务状态。 */
export interface AuditExportTask {
  taskId: string
  state: 'pending' | 'running' | 'completed' | 'failed'
  rowCount?: number | null
  failureReason?: string
}

/** 查询审计事件列表。 */
export function listAuditEvents(params: AuditEventQuery) {
  return axios.get(apiAuditPath('/events'), { params })
}

/** 读取事件详情。 */
export function getAuditEvent(eventId: string) {
  return axios.get(apiAuditPath(`/events/${eventId}`))
}

/** 读取 trace 时间线。 */
export function getAuditTrace(traceId: string, limit = 200) {
  return axios.get(apiAuditPath(`/traces/${traceId}`), { params: { limit } })
}

/** 读取资源时间线。 */
export function getAuditResourceTimeline(
  resourceType: string,
  resourceId: string,
  params: { limit?: number; start?: string; end?: string } = {},
) {
  return axios.get(
    apiAuditPath(`/resources/${encodeURIComponent(resourceType)}/${encodeURIComponent(resourceId)}/events`),
    { params },
  )
}

/** 读取逻辑操作全过程。 */
export function getAuditOperation(operationId: string) {
  return axios.get(apiAuditPath(`/operations/${operationId}`))
}

/** 提交异步导出。 */
export function createAuditExport(payload: {
  category?: string
  moduleId?: string
  actionId?: string
  severity?: string
  outcome?: string
  actorId?: string
  targetType?: string
  targetId?: string
  start?: string
  end?: string
  fieldScope?: 'authorized' | 'public'
}) {
  return axios.post(apiAuditPath('/export'), payload)
}

/** 查询导出任务状态。 */
export function getAuditExportTask(taskId: string) {
  return axios.get(apiAuditPath(`/export/${taskId}`))
}

/** 获取受控下载地址（下载时服务端重校验权限）。 */
export function getAuditExportDownload(taskId: string) {
  return axios.get(apiAuditPath(`/export/${taskId}/download`))
}

/** 读取审计注册元数据。 */
export function getAuditRegistry() {
  return axios.get(apiAuditPath('/registry'))
}