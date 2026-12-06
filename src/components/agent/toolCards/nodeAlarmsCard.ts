import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, pickValue } from './toolCardUtils.ts'
import { formatBrowserDateTime } from '@/shared/time/datetime'

type NodeAlarmsToolData = Record<string, any>
type AlarmTone = 'danger' | 'warning' | 'info'
type SummaryTone = 'normal' | 'failed'

interface NodeAlarmsShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

interface NodeAlarmItemModel {
  id: string
  severity: string
  tone: AlarmTone
  title: string
  time: string
}

interface NodeAlarmRequestRowModel {
  icon: string
  label: string
  value: string
}

interface NodeAlarmsCardModel {
  shell: NodeAlarmsShellModel
  running: boolean
  nodeUuid: string
  requestRows: NodeAlarmRequestRowModel[]
  progress: number
  runningText: string
  alarms: NodeAlarmItemModel[]
  total: number
  actionLabel: string
  emptyLabel: string
  summary: string
  summaryTone: SummaryTone
}

function normalizeSeverity(value: unknown): { label: string; tone: AlarmTone } {
  const normalized = String(value || '提示').toLowerCase()
  if (normalized.includes('critical') || normalized.includes('danger') || normalized.includes('error') || normalized.includes('严重')) {
    return { label: '严重', tone: 'danger' }
  }
  if (normalized.includes('warning') || normalized.includes('warn') || normalized.includes('警告')) {
    return { label: '警告', tone: 'warning' }
  }
  return { label: '提示', tone: 'info' }
}

function alarmRows(record: Record<string, any>) {
  return asArray(pickValue(record, ['events', 'alarms', 'items', 'data'], []))
}

function timeLabel(value: unknown) {
  const text = String(value || '刚刚')
  return formatBrowserDateTime(text, {
    year: undefined,
    month: undefined,
    day: undefined,
    hour: '2-digit',
    minute: '2-digit',
    second: undefined,
  }) || text
}

function statusLabel(status: ToolStatus, total: number, explicit?: string) {
  if (status === 'running') return explicit || '调用中'
  if (status === 'failed') return explicit || '执行失败'
  if (total > 0) return `发现 ${total} 条`
  return explicit || '无告警'
}

function scopeLabel(args: Record<string, any>) {
  const value = pickValue(args, ['node_scope', 'scope', 'node_name', 'node_uuid', 'node'], '全部节点')
  return String(value || '全部节点')
}

function alarmStatusLabel(args: Record<string, any>) {
  const value = String(pickValue(args, ['alarm_status', 'status', 'state'], 'active')).toLowerCase()
  if (['active', 'open', 'running'].includes(value)) return '活跃告警'
  if (['resolved', 'closed'].includes(value)) return '已恢复'
  if (value === 'all') return '全部告警'
  return String(pickValue(args, ['alarm_status', 'status', 'state'], '活跃告警'))
}

function progressValue(tool: NodeAlarmsToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 64))
  if (!Number.isFinite(number)) return 64
  return Math.max(0, Math.min(100, Math.round(number)))
}

function nodeUuid(args: Record<string, any>, record: Record<string, any>) {
  return String(pickValue(args, ['node_uuid', 'nodeUuid', 'uuid'], pickValue(record, ['node_uuid', 'nodeUuid', 'uuid'], '')))
}

/** 将节点告警工具结果规范化为告警列表卡片展示模型。 */
export function buildNodeAlarmsCardModel(tool: NodeAlarmsToolData): NodeAlarmsCardModel {
  const record = tool.resultRecord || {}
  const args = tool.args || {}
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const rows = running ? [] : alarmRows(record)
  const total = running ? 0 : (Number(pickValue(record, ['total', 'count'], rows.length)) || 0)
  const failed = status === 'failed'
  const targetNodeUuid = nodeUuid(args, record)
  const alarms = rows.slice(0, 3).map((alarm, index) => {
    const severity = normalizeSeverity(pickValue(alarm, ['severity', 'level', 'type'], '提示'))
    const node = String(pickValue(alarm, ['node_name', 'hostname', 'node'], '节点'))
    const message = String(pickValue(alarm, ['message', 'title', 'content'], '告警事件'))
    return {
      id: String(alarm.id || index),
      severity: severity.label,
      tone: severity.tone,
      title: `${node} · ${message}`,
      time: timeLabel(pickValue(alarm, ['time', 'age', 'created_at', 'timestamp'], '刚刚')),
    }
  })

  return {
    shell: {
      title: String(tool.title || (running ? '获取节点告警' : '节点告警')),
      name: String(tool.name || 'get_node_alarms'),
      icon: String(tool.icon || 'mdi-bell-outline'),
      status,
      statusLabel: statusLabel(status, total, tool.statusLabel),
      tone: (failed ? 'failed' : (running ? (tool.tone || 'read') : (total > 0 ? 'write' : (tool.tone || 'read')))) as ToolTone,
      riskLevel: tool.riskLevel,
      duration: String(tool.duration || ''),
    },
    running,
    nodeUuid: targetNodeUuid,
    requestRows: [
      { icon: 'mdi-sitemap-outline', label: '节点范围', value: scopeLabel(args) },
      { icon: 'mdi-pulse', label: '状态', value: alarmStatusLabel(args) },
      { icon: 'mdi-format-list-bulleted', label: '数量限制', value: String(pickValue(args, ['limit', 'count', 'pageSize'], 20)) },
    ],
    progress: progressValue(tool),
    runningText: '正在查询节点事件...',
    alarms,
    total,
    actionLabel: '查看全部告警',
    emptyLabel: '暂无告警',
    summary: String(tool.error || tool.summary || record.message || ''),
    summaryTone: failed ? 'failed' : 'normal',
  }
}
