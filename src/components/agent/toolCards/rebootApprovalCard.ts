import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { pickValue } from './toolCardUtils.ts'

type RebootApprovalToolData = Record<string, any>

interface RebootApprovalShellModel {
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

interface RebootApprovalCardModel {
  shell: RebootApprovalShellModel
  mode: 'approval' | 'sent'
  shellStatus: ToolStatus
  statusLabel: string
  title: string
  node: string
  address: string
  operationLabel: string
  auditLabel: string
  riskLabel: string
  warningText: string
  noticeText: string
  verifyTitle: string
  verifyHint: string
  verifyDigits: string[]
  deadlineLabel: string
  cancelLabel: string
  approveLabel: string
}

const RISK_LABELS: Record<string, string> = {
  read: '只读',
  write: '写入',
  danger: '危险',
  system: '系统级',
}

function operationKey(tool: RebootApprovalToolData) {
  return String(tool.key || tool.name || '')
}

function isShutdown(tool: RebootApprovalToolData) {
  return operationKey(tool) === 'shutdown_node'
}

function normalizeStatus(tool: RebootApprovalToolData) {
  return (tool.status === 'running' ? 'waiting_approval' : (tool.status || 'waiting_approval')) as ToolStatus
}

function statusLabel(tool: RebootApprovalToolData, status: ToolStatus) {
  if (status === 'waiting_approval') return '等待确认'
  return String(tool.statusLabel || (status === 'failed' ? '验证失败' : '已发送'))
}

function deadlineLabel(tool: RebootApprovalToolData) {
  const seconds = Number(pickValue(tool.metadata || {}, ['expires_in_seconds', 'ttl_seconds'], NaN))
  if (!Number.isFinite(seconds) || seconds <= 0) return '4:58 后自动拒绝'
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return `${minutes}:${String(rest).padStart(2, '0')} 后自动拒绝`
}

/** 将重启/关机节点审批工具调用规范化为系统级二次验证卡片模型。 */
export function buildRebootApprovalCardModel(tool: RebootApprovalToolData): RebootApprovalCardModel {
  const args = tool.args || {}
  const result = tool.resultRecord || {}
  const status = normalizeStatus(tool)
  const sent = status === 'completed'
  const title = String(tool.title || (sent ? (isShutdown(tool) ? '关机命令已发送' : '重启命令已发送') : isShutdown(tool) ? '关闭节点' : '重启节点'))
  const name = String(tool.name || operationKey(tool) || 'reboot_node')
  const riskLevel = String(tool.riskLevel || tool.metadata?.risk_level || 'system')
  const statusText = statusLabel(tool, status)

  return {
    shell: {
      title,
      name,
      icon: String(tool.icon || (isShutdown(tool) ? 'mdi-power-off' : 'mdi-power')),
      status,
      statusLabel: statusText,
      tone: status === 'failed' ? 'failed' : sent ? 'read' : 'system',
      riskLevel: sent ? '' : riskLevel,
      duration: String(tool.duration || ''),
      statusTone: sent ? 'success' : '',
      accentTone: '',
      iconTone: sent ? 'success' : '',
    },
    mode: sent ? 'sent' : 'approval',
    shellStatus: status,
    statusLabel: statusText,
    title,
    node: String(pickValue(args, ['node_name', 'node_uuid', 'node', 'target'], '-')),
    address: String(pickValue(result, ['address', 'ip'], pickValue(args, ['address', 'ip'], '-'))),
    operationLabel: isShutdown(tool) ? 'shutdown' : 'reboot',
    auditLabel: String(pickValue(result, ['audit', 'audit_status'], '已记录')),
    riskLabel: RISK_LABELS[riskLevel] || riskLevel,
    warningText: isShutdown(tool)
      ? '节点将立即关闭，当前连接和运行中的任务会中断。'
      : '节点将立即重启，当前连接和运行中的任务会中断。',
    noticeText: isShutdown(tool)
      ? '节点将停止服务并断开连接。'
      : '节点连接将暂时中断。',
    verifyTitle: '安全确认',
    verifyHint: '完成账号身份确认后继续执行此操作',
    verifyDigits: ['1', '2', '3', '4', '5', '6'],
    deadlineLabel: deadlineLabel(tool),
    cancelLabel: '取消',
    approveLabel: '验证并执行',
  }
}
