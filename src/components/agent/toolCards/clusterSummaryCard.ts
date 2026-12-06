import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { pickValue } from './toolCardUtils.ts'

type ClusterSummaryToolData = Record<string, any>
type MetricTone = 'success' | 'muted'
type SummaryTone = 'success' | 'failed'

interface ClusterSummaryShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

interface ClusterSummaryMetricModel {
  key: string
  label: string
  value: string
  tone: MetricTone
  rate?: number
}

interface ClusterSummaryRequestRowModel {
  icon: string
  label: string
  value: string
}

interface ClusterSummaryCardModel {
  shell: ClusterSummaryShellModel
  running: boolean
  requestRows: ClusterSummaryRequestRowModel[]
  progress: number
  runningText: string
  metrics: ClusterSummaryMetricModel[]
  summary: string
  summaryIcon: string
  summaryTone: SummaryTone
}

function numberValue(value: unknown, fallback = 0) {
  const number = Number(value ?? fallback)
  return Number.isFinite(number) ? number : fallback
}

function normalizeRate(record: Record<string, any>, total: number, online: number) {
  const explicit = pickValue(record, ['online_rate', 'availability'], undefined)
  const raw = explicit === undefined
    ? (total > 0 ? (online / total) * 100 : 0)
    : numberValue(explicit, 0)
  const percent = raw > 0 && raw <= 1 ? raw * 100 : raw
  return Math.max(0, Math.min(100, Math.round(percent * 10) / 10))
}

function formatRate(rate: number) {
  return Number.isInteger(rate) ? `${rate}%` : `${rate.toFixed(1)}%`
}

function buildSummary(tool: ClusterSummaryToolData, record: Record<string, any>, offline: number) {
  const explicitSummary = String(tool.summary || record.summary || record.message || '')
  if (explicitSummary) return explicitSummary
  const clusterName = String(pickValue(record, ['group_name', 'cluster_name'], '集群'))
  if (offline > 0) return `${clusterName}状态正常，${offline} 个节点离线。`
  return `${clusterName}状态正常，全部节点在线。`
}

function progressValue(tool: ClusterSummaryToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 56))
  if (!Number.isFinite(number)) return 56
  return Math.max(0, Math.min(100, Math.round(number)))
}

/** 将集群摘要工具结果规范化为结果卡片展示模型。 */
export function buildClusterSummaryCardModel(tool: ClusterSummaryToolData): ClusterSummaryCardModel {
  const record = tool.resultRecord || {}
  const args = tool.args || {}
  const total = numberValue(pickValue(record, ['total', 'node_total', 'total_nodes', 'nodes_total'], 0))
  const online = numberValue(pickValue(record, ['online', 'online_nodes', 'active_nodes'], 0))
  const offline = numberValue(pickValue(record, ['offline', 'offline_nodes'], Math.max(total - online, 0)))
  const onlineRate = normalizeRate(record, total, online)
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const summaryTone: SummaryTone = status === 'failed' ? 'failed' : 'success'

  return {
    shell: {
      title: String(tool.title || (running ? '获取集群摘要' : '集群摘要')),
      name: String(tool.name || 'get_cluster_summary'),
      icon: String(tool.icon || 'mdi-sitemap-outline'),
      status,
      statusLabel: String(tool.statusLabel || (running ? '调用中' : status === 'failed' ? '执行失败' : '已完成')),
      tone: (tool.tone || 'read') as ToolTone,
      riskLevel: tool.riskLevel,
      duration: String(tool.duration || ''),
    },
    running,
    requestRows: [
      {
        icon: 'mdi-account-group-outline',
        label: '节点组',
        value: String(pickValue(args, ['group_name', 'cluster_name', 'group'], pickValue(record, ['group_name', 'cluster_name'], '生产集群'))),
      },
      {
        icon: 'mdi-clock-outline',
        label: '统计范围',
        value: String(pickValue(args, ['summary_scope', 'scope', 'range'], '在线与离线节点')),
      },
      {
        icon: 'mdi-shield-check-outline',
        label: '权限',
        value: String(pickValue(args, ['permission', 'permission_code'], 'group.read')),
      },
    ],
    progress: progressValue(tool),
    runningText: '正在汇总集群状态...',
    metrics: [
      { key: 'total', label: '节点总数', value: String(total), tone: 'success' },
      { key: 'online', label: '在线节点', value: String(online), tone: 'success' },
      { key: 'offline', label: '离线节点', value: String(offline), tone: 'muted' },
      { key: 'onlineRate', label: '在线率', value: formatRate(onlineRate), tone: 'success', rate: onlineRate },
    ],
    summary: buildSummary(tool, record, offline),
    summaryIcon: summaryTone === 'failed' ? 'mdi-close-circle-outline' : 'mdi-check-circle-outline',
    summaryTone,
  }
}
