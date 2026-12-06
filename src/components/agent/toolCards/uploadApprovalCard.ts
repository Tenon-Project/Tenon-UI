import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { pickValue } from './toolCardUtils.ts'

type UploadApprovalToolData = Record<string, any>

interface UploadApprovalShellModel {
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

export interface UploadApprovalCardModel {
  shell: UploadApprovalShellModel
  mode: 'approval' | 'created' | 'failed'
  target: string
  source: string
  remote: string
  size: string
  warningText: string
  taskUuid: string
  rawTaskUuid: string
  taskStatusLabel: string
  receiveDirectory: string
  resultText: string
  errorText: string
  actionLabel: string
  deadlineLabel: string
  rejectLabel: string
  approveLabel: string
}

function normalizeStatus(tool: UploadApprovalToolData) {
  return (tool.status === 'running' ? 'waiting_approval' : (tool.status || 'waiting_approval')) as ToolStatus
}

function statusLabel(tool: UploadApprovalToolData, status: ToolStatus) {
  if (status === 'waiting_approval') return '等待审批'
  return String(tool.statusLabel || (status === 'failed' ? '创建失败' : '已创建'))
}

function targetLabel(args: Record<string, any>) {
  const explicit = pickValue(args, ['group_name', 'target_name', 'target'], '')
  if (explicit) return String(explicit)
  const groupId = pickValue(args, ['group_id'], '')
  if (groupId) return `集群 ${groupId}`
  const node = pickValue(args, ['node_name', 'node_uuid', 'node'], '')
  if (node) return `节点 ${node}`
  return '-'
}

function formatFileSize(value: unknown) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes <= 0) return '-'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = bytes
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex += 1
  }
  const precision = Number.isInteger(size) ? 0 : 1
  return `${size.toFixed(precision)} ${units[unitIndex]}`
}

function deadlineLabel(tool: UploadApprovalToolData) {
  const seconds = Number(pickValue(tool.metadata || {}, ['expires_in_seconds', 'ttl_seconds'], NaN))
  if (!Number.isFinite(seconds) || seconds <= 0) return '4:58 后自动拒绝'
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return `${minutes}:${String(rest).padStart(2, '0')} 后自动拒绝`
}

function warningText(args: Record<string, any>, result: Record<string, any>) {
  const count = pickValue(args, ['node_count', 'target_count', 'nodes_count'], pickValue(result, ['node_count', 'target_count'], ''))
  if (count) return `文件将分发到 ${count} 个节点。`
  return '文件将分发到目标节点。'
}

function compactTaskId(value: string) {
  if (value.length <= 14) return value
  return `${value.slice(0, 8)}...${value.slice(-4)}`
}

function taskStatusLabel(value: unknown) {
  const normalized = String(value || 'started').toLowerCase()
  const map: Record<string, string> = {
    started: '已下发',
    pending: '已创建',
    running: '分发中',
    success: '已完成',
    completed: '已完成',
    failed: '分发失败',
    failure: '分发失败',
  }
  return map[normalized] || String(value || '已下发')
}

function distributionTaskId(record: Record<string, any>) {
  return String(pickValue(record, ['task_uuid', 'task_id', 'uuid', 'id'], ''))
}

function requestId(record: Record<string, any>) {
  return String(pickValue(record, ['request_id'], ''))
}

function resultText(args: Record<string, any>, record: Record<string, any>) {
  const count = pickValue(args, ['node_count', 'target_count', 'nodes_count'], pickValue(record, ['node_count', 'target_count'], ''))
  if (requestId(record) && !distributionTaskId(record)) {
    if (count) return `文件上传请求已下发，将由 ${count} 个节点拉取 workspace artifact。`
    return '文件上传请求已下发，目标节点将拉取 workspace artifact。'
  }
  if (count) return `已创建集群文件分发任务，将在事务提交后下发到 ${count} 个节点。`
  return '已创建集群文件分发任务，将在事务提交后下发到目标节点。'
}

/** 将 upload_file 审批请求规范化为文件分发审批卡片模型。 */
export function buildUploadApprovalCardModel(tool: UploadApprovalToolData): UploadApprovalCardModel {
  const args = tool.args || {}
  const result = tool.resultRecord || {}
  const rawStatus = String(tool.status || 'waiting_approval')
  const created = rawStatus === 'completed'
    && Boolean(pickValue(result, ['request_id', 'task_uuid', 'task_id', 'uuid', 'id'], ''))
  const isDistributionTask = Boolean(distributionTaskId(result))
  const failed = rawStatus === 'failed'
  const mode: UploadApprovalCardModel['mode'] = failed ? 'failed' : created ? 'created' : 'approval'
  const status = normalizeStatus(tool)
  const riskLevel = String(tool.riskLevel || tool.metadata?.risk_level || 'write')
  const sizeValue = pickValue(result, ['size_bytes', 'bytes'], pickValue(args, ['size_bytes', 'bytes'], 0))
  const taskId = String(pickValue(result, ['request_id', 'task_uuid', 'task_id', 'uuid', 'id'], ''))

  return {
    shell: {
      title: String(created && isDistributionTask && (!tool.title || tool.title === '上传文件') ? '分发任务已创建' : (tool.title || '上传文件')),
      name: String(tool.name || 'upload_file'),
      icon: String(tool.icon || 'mdi-cloud-upload-outline'),
      status,
      statusLabel: statusLabel(tool, status),
      tone: (failed ? 'failed' : created ? 'read' : 'write') as ToolTone,
      riskLevel: created ? '' : riskLevel,
      duration: String(tool.duration || ''),
      statusTone: created ? 'success' : '',
      accentTone: created ? 'success' : '',
      iconTone: created ? 'success' : '',
    },
    mode,
    target: targetLabel(args),
    source: String(pickValue(args, ['artifact_id', 'source_path', 'source', 'file_path', 'local_path'], pickValue(result, ['file_name'], '-'))),
    remote: String(pickValue(args, ['remote_path', 'path', 'dest', 'destination'], '-')),
    size: formatFileSize(sizeValue),
    warningText: warningText(args, result),
    taskUuid: taskId ? compactTaskId(taskId) : '-',
    rawTaskUuid: taskId,
    taskStatusLabel: taskStatusLabel(pickValue(result, ['status', 'task_status'], 'started')),
    receiveDirectory: String(pickValue(result, ['receive_directory'], '-')),
    resultText: resultText(args, result),
    errorText: String(tool.error || result.error || result.reason || '文件分发任务创建失败'),
    actionLabel: created && isDistributionTask ? '查看分发任务' : '复制请求 ID',
    deadlineLabel: deadlineLabel(tool),
    rejectLabel: '拒绝',
    approveLabel: '批准分发',
  }
}
