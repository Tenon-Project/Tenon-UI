import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, formatPercent, formatValue, numericPercent, pickValue } from './toolCardUtils.ts'

type NetworkStatsToolData = Record<string, any>

interface NetworkStatsShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

interface NetworkInterfaceModel {
  name: string
  rx: string
  tx: string
  loss: string
  /** 真实历史丢包率序列；后端未提供时为空数组，界面不应绘制曲线。 */
  trend: number[]
}

export interface NetworkStatsRequestRowModel {
  icon: string
  label: string
  value: string
}

export interface NetworkStatsCardModel {
  shell: NetworkStatsShellModel
  running: boolean
  failed: boolean
  nodeUuid: string
  requestRows: NetworkStatsRequestRowModel[]
  progress: number
  runningText: string
  nodeName: string
  interfaces: NetworkInterfaceModel[]
  errorTitle: string
  reason: string
  code: string
  primaryAction: string
  secondaryAction: string
  footerText: string
}

function cardTitle(value: unknown, running: boolean) {
  return String(value || (running ? '获取网络统计' : '网络统计'))
}

function formatLossPercent(value: unknown) {
  if (typeof value === 'string' && value.trim().endsWith('%')) return value
  const number = Number(value ?? 0)
  if (!Number.isFinite(number)) return '0%'
  return `${number.toFixed(2).replace(/\.?0+$/, '')}%`
}

/**
 * 从接口记录中读取真实丢包率历史序列。
 *
 * 后端未下发历史数据时返回空数组，由界面显示占位文案，避免用构造的曲线
 * 冒充真实趋势。
 *
 * @param record 单个网卡的原始记录。
 * @returns 丢包率数值序列。
 */
function interfaceTrend(record: Record<string, any>): number[] {
  const raw = pickValue(record, ['loss_history', 'loss_trend', 'history'], undefined)
  if (!Array.isArray(raw)) return []
  return raw
    .map(item => numericPercent(item))
    .filter(value => Number.isFinite(value))
}

function interfaceRows(record: Record<string, any>): NetworkInterfaceModel[] {
  return asArray(record.interfaces).map((row, index) => ({
    name: String(pickValue(row, ['name', 'interface', 'iface'], `eth${index}`)),
    rx: formatValue(pickValue(row, ['rx', 'inbound', 'receive', 'rx_rate'], '-')),
    tx: formatValue(pickValue(row, ['tx', 'outbound', 'transmit', 'tx_rate'], '-')),
    loss: formatLossPercent(pickValue(row, ['loss', 'packet_loss', 'loss_rate'], 0)),
    trend: interfaceTrend(row),
  }))
}

function progressValue(tool: NetworkStatsToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 55))
  if (!Number.isFinite(number)) return 55
  return Math.max(0, Math.min(100, Math.round(number)))
}

function nodeUuid(args: Record<string, any>, record: Record<string, any>) {
  return String(pickValue(args, ['node_uuid', 'nodeUuid', 'uuid'], pickValue(record, ['node_uuid', 'nodeUuid', 'uuid'], '')))
}

/** 将 get_network_stats 工具结果规范化为网络统计卡片模型。 */
export function buildNetworkStatsCardModel(tool: NetworkStatsToolData): NetworkStatsCardModel {
  const result = tool.resultRecord || {}
  const args = tool.args || {}
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const failed = status === 'failed'
  const targetNodeUuid = nodeUuid(args, result)

  return {
    shell: {
      title: cardTitle(tool.title, running),
      name: String(tool.name || 'get_network_stats'),
      icon: String(tool.icon || 'mdi-lan'),
      status,
      statusLabel: String(tool.statusLabel || (running ? '调用中' : failed ? '执行失败' : '已完成')),
      tone: (failed ? 'failed' : tool.tone || 'read') as ToolTone,
      riskLevel: running ? '' : tool.riskLevel,
      duration: String(tool.duration || ''),
    },
    running,
    failed,
    nodeUuid: targetNodeUuid,
    requestRows: [
      {
        icon: 'mdi-server-network',
        label: '节点',
        value: String(pickValue(args, ['node_name', 'node_uuid', 'node'], pickValue(result, ['node_name', 'hostname', 'node'], targetNodeUuid || '-'))),
      },
      {
        icon: 'mdi-expansion-card',
        label: '网卡',
        value: String(pickValue(args, ['interface_scope', 'interface', 'iface', 'scope'], '全部接口')),
      },
      {
        icon: 'mdi-shield-key-outline',
        label: '权限',
        value: String(pickValue(args, ['permission', 'permission_code'], 'node.info')),
      },
    ],
    progress: progressValue(tool),
    runningText: '正在读取网络接口流量...',
    nodeName: String(pickValue(result, ['node_name', 'hostname', 'node'], pickValue(args, ['node_uuid'], '-'))),
    interfaces: running ? [] : interfaceRows(result),
    errorTitle: String(tool.error || pickValue(result, ['message', 'title'], '无法读取节点网络指标')),
    reason: String(pickValue(result, ['reason', 'detail'], tool.error || '节点暂时离线')),
    code: String(pickValue(result, ['code', 'error_code', 'error'], 'NODE_OFFLINE')),
    primaryAction: '重试',
    secondaryAction: '查看节点状态',
    footerText: running ? '' : failed ? '网络统计读取失败' : '网络状态稳定',
  }
}
