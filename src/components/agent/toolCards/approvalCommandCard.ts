import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { pickValue } from './toolCardUtils.ts'

type ApprovalCommandToolData = Record<string, any>

interface ApprovalCommandShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
  statusTone?: 'success' | ''
}

interface ApprovalCommandCardModel {
  shell: ApprovalCommandShellModel
  mode: 'approval' | 'submitted'
  shellStatus: ToolStatus
  statusLabel: string
  target: string
  basePath: string
  command: string
  commandPreview: string
  riskLabel: string
  protocolLabel: string
  warningText: string
  deadlineLabel: string
  rejectLabel: string
  approveLabel: string
  taskUuid: string
  rawTaskUuid: string
  taskStatusLabel: string
  progress: number
  resultActionLabel: string
}

const RISK_LABELS: Record<string, string> = {
  read: '只读',
  write: '写入',
  danger: '高风险',
  system: '系统级',
}

function compactCommand(command: string, maxLength = 96) {
  if (command.length <= maxLength) return command
  return `${command.slice(0, Math.max(0, maxLength - 3))}...`
}

function compactTaskId(value: string) {
  if (value.length <= 10) return value
  return `${value.slice(0, 8)}...`
}

function targetLabel(args: Record<string, any>) {
  const explicit = pickValue(args, ['group_name', 'target_name', 'target'], '')
  if (explicit) return String(explicit)
  const groupId = pickValue(args, ['group_id'], '')
  if (groupId) return `节点组 ${groupId}`
  return String(pickValue(args, ['node_uuid'], '生产集群'))
}

function resultTargetLabel(args: Record<string, any>, record: Record<string, any>) {
  const explicit = pickValue(record, ['group_name', 'target_name', 'target'], '')
  if (explicit) return String(explicit)
  return targetLabel(args)
}

function taskStatusLabel(value: unknown) {
  const normalized = String(value || 'running').toLowerCase()
  const map: Record<string, string> = {
    running: '执行中',
    queued: '排队中',
    pending: '排队中',
    completed: '已完成',
    success: '已完成',
    failed: '执行失败',
  }
  return map[normalized] || String(value || '执行中')
}

function progressValue(tool: ApprovalCommandToolData) {
  const record = tool.resultRecord || {}
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], pickValue(record, ['progress', 'percent'], 58)))
  if (!Number.isFinite(number)) return 58
  return Math.max(0, Math.min(100, Math.round(number)))
}

function deadlineLabel(tool: ApprovalCommandToolData) {
  const seconds = Number(pickValue(tool.metadata || {}, ['expires_in_seconds', 'ttl_seconds'], NaN))
  if (!Number.isFinite(seconds) || seconds <= 0) return '4:58 后自动拒绝'
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return `${minutes}:${String(rest).padStart(2, '0')} 后自动拒绝`
}

function warningText(args: Record<string, any>) {
  const count = pickValue(args, ['node_count', 'target_count', 'nodes_count'], '')
  if (count) return `该操作将在 ${count} 个节点上执行 Shell 命令。`
  return '该操作将在目标范围内执行 Shell 命令。'
}

/** 将执行命令审批工具调用规范化为审批卡片展示模型。 */
export function buildApprovalCommandCardModel(tool: ApprovalCommandToolData): ApprovalCommandCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const rawStatus = String(tool.status || 'waiting_approval')
  const submitted = rawStatus === 'completed'
    && (tool.statusLabel === '已提交' || Boolean(pickValue(record, ['task_uuid', 'task_id', 'uuid', 'id'], '')))
  const status = (tool.status === 'running' ? 'waiting_approval' : (tool.status || 'waiting_approval')) as ToolStatus
  const riskLevel = String(tool.riskLevel || tool.metadata?.risk_level || 'write')
  const command = String(pickValue(record, ['command', 'shell', 'cmd'], pickValue(args, ['shell', 'command', 'cmd'], '')))
  const statusLabel = status === 'waiting_approval'
    ? '等待审批'
    : String(tool.statusLabel || (status === 'failed' ? '执行失败' : submitted ? '已提交' : '已完成'))
  const taskId = String(pickValue(record, ['task_uuid', 'task_id', 'uuid', 'id'], 'cmd-8f42...'))

  return {
    shell: {
      title: String(tool.title || (submitted ? '命令任务已创建' : '执行命令')),
      name: String(tool.name || 'execute_command'),
      icon: String(tool.icon || 'mdi-console-line'),
      status,
      statusLabel,
      tone: (submitted ? 'read' : 'write') as ToolTone,
      riskLevel: submitted ? '' : riskLevel,
      duration: String(tool.duration || ''),
      statusTone: submitted ? 'success' : '',
    },
    mode: submitted ? 'submitted' : 'approval',
    shellStatus: status,
    statusLabel,
    target: submitted ? resultTargetLabel(args, record) : targetLabel(args),
    basePath: String(pickValue(args, ['base_path', 'cwd', 'path'], '/')),
    command,
    commandPreview: compactCommand(command),
    riskLabel: RISK_LABELS[riskLevel] || riskLevel,
    protocolLabel: String(tool.metadata?.display?.protocol || tool.metadata?.protocol || ''),
    warningText: warningText(args),
    deadlineLabel: deadlineLabel(tool),
    rejectLabel: '拒绝',
    approveLabel: '批准执行',
    taskUuid: compactTaskId(taskId),
    rawTaskUuid: taskId,
    taskStatusLabel: taskStatusLabel(pickValue(record, ['task_status', 'status'], 'running')),
    progress: progressValue(tool),
    resultActionLabel: '查看执行结果',
  }
}
