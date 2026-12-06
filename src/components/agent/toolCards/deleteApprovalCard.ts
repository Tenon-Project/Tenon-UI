import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { isRecord, pickValue } from './toolCardUtils.ts'

type DeleteApprovalToolData = Record<string, any>

interface DeleteApprovalShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
  statusTone?: 'success' | ''
  accentTone?: 'success' | ''
  iconTone?: 'success' | ''
}

export interface DeleteApprovalCardModel {
  shell: DeleteApprovalShellModel
  mode: 'approval' | 'deleted' | 'failed'
  node: string
  path: string
  impact: string
  warningText: string
  resultText: string
  errorText: string
  actionLabel: string
  requestId: string
  deadlineLabel: string
  cancelLabel: string
  confirmLabel: string
}

function unwrapDeleteResult(record: Record<string, any>) {
  const candidates = [
    record.result?.result,
    record.result,
    record,
  ]
  return candidates.find(isRecord) || {}
}

function failed(tool: DeleteApprovalToolData, record: Record<string, any>) {
  const unwrapped = unwrapDeleteResult(record)
  return tool.status === 'failed'
    || unwrapped.success === false
    || unwrapped.ok === false
    || Boolean(tool.error || record.error || unwrapped.error || unwrapped.reason)
}

function deleted(tool: DeleteApprovalToolData, record: Record<string, any>) {
  const rawStatus = String(tool.status || '')
  const unwrapped = unwrapDeleteResult(record)
  const resultStatus = String(pickValue(unwrapped, ['status', 'state'], pickValue(record, ['status', 'state'], ''))).toLowerCase()
  return rawStatus === 'completed'
    || rawStatus === 'success'
    || unwrapped.success === true
    || unwrapped.ok === true
    || unwrapped.deleted === true
    || ['completed', 'success', 'deleted', 'dispatched'].includes(resultStatus)
}

function normalizeStatus(mode: DeleteApprovalCardModel['mode'], tool: DeleteApprovalToolData) {
  if (mode === 'approval') return 'waiting_approval'
  if (mode === 'failed') return 'failed'
  return tool.status === 'running' ? 'running' : 'completed'
}

function statusLabel(tool: DeleteApprovalToolData, mode: DeleteApprovalCardModel['mode']) {
  if (mode === 'approval') return '等待审批'
  if (mode === 'failed') return String(tool.statusLabel || '删除失败')
  return String(tool.statusLabel || '已完成')
}

function deadlineLabel(tool: DeleteApprovalToolData) {
  const seconds = Number(pickValue(tool.metadata || {}, ['expires_in_seconds', 'ttl_seconds'], NaN))
  if (!Number.isFinite(seconds) || seconds <= 0) return '4:58 后自动拒绝'
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return `${minutes}:${String(rest).padStart(2, '0')} 后自动拒绝`
}

function requestId(record: Record<string, any>) {
  const unwrapped = unwrapDeleteResult(record)
  return String(pickValue(record, ['request_id'], pickValue(unwrapped, ['request_id'], '')))
}

function resultText(record: Record<string, any>) {
  const unwrapped = unwrapDeleteResult(record)
  const message = pickValue(record, ['message'], pickValue(unwrapped, ['message'], ''))
  if (message) return String(message)
  if (String(pickValue(unwrapped, ['status', 'state'], '')).toLowerCase() === 'dispatched') {
    return '删除请求已下发，等待节点返回最终结果。'
  }
  return '文件已删除，节点已返回删除成功结果。'
}

/** 将 delete_file 审批请求规范化为不可恢复删除确认卡片模型。 */
export function buildDeleteApprovalCardModel(tool: DeleteApprovalToolData): DeleteApprovalCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const mode: DeleteApprovalCardModel['mode'] = failed(tool, record) ? 'failed' : deleted(tool, record) ? 'deleted' : 'approval'
  const status = normalizeStatus(mode, tool)
  const riskLevel = String(tool.riskLevel || tool.metadata?.risk_level || 'danger')

  const resultRequestId = requestId(record)

  return {
    shell: {
      title: String(
        mode === 'deleted' && (!tool.title || tool.title === '删除文件') ? '文件删除结果'
          : mode === 'failed' && (!tool.title || tool.title === '删除文件') ? '删除失败'
            : (tool.title || '删除文件'),
      ),
      name: String(tool.name || 'delete_file'),
      icon: String(tool.icon || 'mdi-file-remove-outline'),
      status,
      statusLabel: statusLabel(tool, mode),
      tone: mode === 'failed' ? 'failed' : mode === 'deleted' ? 'read' : 'danger',
      riskLevel: mode === 'approval' ? riskLevel : '',
      duration: String(tool.duration || ''),
      statusTone: mode === 'deleted' ? 'success' : '',
      accentTone: mode === 'deleted' ? 'success' : '',
      iconTone: mode === 'deleted' ? 'success' : '',
    },
    mode,
    node: String(pickValue(args, ['node_name', 'node_uuid', 'node'], '-')),
    path: String(pickValue(args, ['path', 'remote_path', 'file_path'], '-')),
    impact: '文件删除后无法恢复',
    warningText: '请确认该路径不包含业务数据。',
    resultText: resultText(record),
    errorText: String(tool.error || record.error || unwrapDeleteResult(record).error || unwrapDeleteResult(record).reason || '文件删除失败'),
    actionLabel: resultRequestId ? '查看节点结果' : '',
    requestId: resultRequestId,
    deadlineLabel: deadlineLabel(tool),
    cancelLabel: '取消',
    confirmLabel: '确认删除',
  }
}
