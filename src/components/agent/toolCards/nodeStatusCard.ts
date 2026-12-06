import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { numericPercent, pickValue } from './toolCardUtils.ts'

type NodeStatusToolData = Record<string, any>
type ConnectionTone = 'online' | 'offline'
type SummaryTone = 'normal' | 'failed'

interface NodeStatusShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

interface NodeStatusMetricModel {
  key: string
  label: string
  value: string
  rate: number
  icon: string
}

interface NodeStatusRequestRowModel {
  key: string
  icon: string
  label: string
  value: string
  monospace?: boolean
}

interface NodeStatusCardModel {
  shell: NodeStatusShellModel
  running: boolean
  requestRows: NodeStatusRequestRowModel[]
  progress: number
  runningText: string
  nodeName: string
  ip: string
  connectionLabel: string
  connectionTone: ConnectionTone
  metrics: NodeStatusMetricModel[]
  footerItems: string[]
  summary: string
  summaryTone: SummaryTone
}

function isOnline(value: unknown, status: ToolStatus) {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') return ['online', 'true', '1', '正常'].includes(value.toLowerCase())
  return status !== 'failed'
}

function formatHeartbeatFromDates(lastHeartbeat: unknown, nowValue: unknown) {
  if (!lastHeartbeat) return ''
  const last = new Date(String(lastHeartbeat)).getTime()
  const now = nowValue ? new Date(String(nowValue)).getTime() : Date.now()
  if (!Number.isFinite(last) || !Number.isFinite(now)) return `心跳 ${String(lastHeartbeat)}`
  const seconds = Math.max(0, Math.round((now - last) / 1000))
  if (seconds < 5) return '心跳刚刚更新'
  if (seconds < 60) return `心跳 ${seconds} 秒前`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `心跳 ${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `心跳 ${hours} 小时前`
  return `心跳 ${Math.round(hours / 24)} 天前`
}

function formatHeartbeat(record: Record<string, any>, tool: NodeStatusToolData) {
  const explicit = pickValue(record, ['last_heartbeat_label', 'heartbeat_label'], '')
  if (explicit) return String(explicit)
  return formatHeartbeatFromDates(
    pickValue(record, ['last_heartbeat', 'heartbeat_at'], ''),
    tool.metadata?.now,
  )
}

function progressValue(tool: NodeStatusToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 55))
  if (!Number.isFinite(number)) return 55
  return Math.max(0, Math.min(100, Math.round(number)))
}

function compactUuid(value: unknown) {
  const text = String(value || '').trim()
  if (!text) return '-'
  if (text.length <= 12) return text
  return `${text.slice(0, 4)}...${text.slice(-4)}`
}

/** 将单节点状态工具结果规范化为节点状态卡片展示模型。 */
export function buildNodeStatusCardModel(tool: NodeStatusToolData): NodeStatusCardModel {
  const record = tool.resultRecord || {}
  const args = tool.args || {}
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const online = isOnline(pickValue(record, ['online', 'is_online'], undefined), status)
  const summary = String(tool.error || tool.summary || record.message || '')
  const heartbeat = formatHeartbeat(record, tool)
  const os = String(pickValue(record, ['os', 'system', 'platform'], ''))
  const nodeName = String(pickValue(record, ['name', 'node_name', 'hostname'], pickValue(args, ['node_name', 'hostname', 'name'], '-')))
  const nodeUuid = pickValue(args, ['node_uuid', 'uuid', 'nodeId'], pickValue(record, ['uuid', 'id'], ''))

  return {
    shell: {
      title: String(tool.title || (running ? '获取节点状态' : '节点状态')),
      name: String(tool.name || 'get_node_status'),
      icon: String(tool.icon || 'mdi-server-network-outline'),
      status,
      statusLabel: String(tool.statusLabel || (status === 'running' ? '调用中' : status === 'failed' ? '执行失败' : '已完成')),
      tone: (tool.tone || (status === 'failed' ? 'failed' : 'read')) as ToolTone,
      riskLevel: tool.riskLevel,
      duration: String(tool.duration || ''),
    },
    running,
    requestRows: [
      {
        key: 'node',
        icon: 'mdi-server-network',
        label: '节点',
        value: nodeName || '-',
      },
      {
        key: 'uuid',
        icon: 'mdi-pound-box-outline',
        label: '节点 UUID',
        value: compactUuid(nodeUuid || nodeName),
        monospace: true,
      },
    ],
    progress: progressValue(tool),
    runningText: '正在读取节点状态...',
    nodeName: String(pickValue(record, ['name', 'node_name', 'hostname', 'uuid'], pickValue(args, ['node_uuid'], '-'))),
    ip: String(pickValue(record, ['ip', 'host', 'address'], '-')),
    connectionLabel: online ? '在线' : '离线',
    connectionTone: online ? 'online' : 'offline',
    metrics: [
      { key: 'cpu', label: 'CPU', value: `${numericPercent(pickValue(record, ['cpu_usage', 'cpu'], 0))}%`, rate: numericPercent(pickValue(record, ['cpu_usage', 'cpu'], 0)), icon: 'mdi-chip' },
      { key: 'memory', label: '内存', value: `${numericPercent(pickValue(record, ['memory_usage', 'memory'], 0))}%`, rate: numericPercent(pickValue(record, ['memory_usage', 'memory'], 0)), icon: 'mdi-memory' },
      { key: 'disk', label: '磁盘', value: `${numericPercent(pickValue(record, ['disk_usage', 'disk'], 0))}%`, rate: numericPercent(pickValue(record, ['disk_usage', 'disk'], 0)), icon: 'mdi-harddisk' },
    ],
    footerItems: [os, heartbeat].filter(Boolean),
    summary,
    summaryTone: status === 'failed' ? 'failed' : 'normal',
  }
}
