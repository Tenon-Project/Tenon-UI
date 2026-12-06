import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, formatValue, numericPercent, pickValue } from './toolCardUtils.ts'

type DiskUsageToolData = Record<string, any>
type DiskTone = 'success' | 'warning'
type SuggestionTone = 'normal' | 'warning'

interface DiskUsageShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

export interface DiskUsageRowModel {
  mount: string
  percent: number
  used: string
  total: string
  tone: DiskTone
}

export interface DiskUsageRequestRowModel {
  icon: string
  label: string
  value: string
}

export interface DiskUsageCardModel {
  shell: DiskUsageShellModel
  running: boolean
  requestRows: DiskUsageRequestRowModel[]
  progress: number
  runningText: string
  nodeName: string
  disks: DiskUsageRowModel[]
  suggestion: string
  suggestionTone: SuggestionTone
  suggestionIcon: string
}

function rows(record: Record<string, any>) {
  return asArray(record.disks)
}

function normalizeRows(record: Record<string, any>): DiskUsageRowModel[] {
  return rows(record).map((row) => {
    const percent = numericPercent(pickValue(row, ['usage', 'used_percent', 'percent'], 0))
    return {
      mount: String(pickValue(row, ['mount', 'mountpoint', 'path'], '-')),
      percent,
      used: formatValue(pickValue(row, ['used', 'used_size'], '-')),
      total: formatValue(pickValue(row, ['total', 'size', 'total_size'], '-')),
      tone: percent >= 80 ? 'warning' : 'success',
    }
  })
}

function progressValue(tool: DiskUsageToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 42))
  if (!Number.isFinite(number)) return 42
  return Math.max(0, Math.min(100, Math.round(number)))
}

/** 将 get_disk_usage 工具结果规范化为磁盘使用卡片模型。 */
export function buildDiskUsageCardModel(tool: DiskUsageToolData): DiskUsageCardModel {
  const record = tool.resultRecord || {}
  const args = tool.args || {}
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const disks = running ? [] : normalizeRows(record)
  const warn = disks.find((disk) => disk.percent >= 80)
  const failed = status === 'failed'
  const suggestion = failed
    ? String(tool.error || record.message || '磁盘数据读取失败。')
    : warn
      ? `建议关注 ${warn.mount} 分区容量。`
      : '磁盘容量处于正常范围。'

  return {
    shell: {
      title: String(tool.title || (running ? '获取磁盘使用' : '磁盘使用')),
      name: String(tool.name || 'get_disk_usage'),
      icon: String(tool.icon || 'mdi-harddisk'),
      status,
      statusLabel: String(tool.statusLabel || (status === 'running' ? '调用中' : failed ? '执行失败' : '已完成')),
      tone: (tool.tone || (failed ? 'failed' : 'read')) as ToolTone,
      riskLevel: running ? '' : tool.riskLevel,
      duration: String(tool.duration || ''),
    },
    running,
    requestRows: [
      {
        icon: 'mdi-server-network',
        label: '节点',
        value: String(pickValue(record, ['node_name', 'hostname', 'node'], pickValue(args, ['node_name', 'node_uuid'], '-'))),
      },
      {
        icon: 'mdi-clock-outline',
        label: '范围',
        value: String(pickValue(args, ['scope', 'range', 'mount_scope'], '全部分区')),
      },
      {
        icon: 'mdi-shield-key-outline',
        label: '权限',
        value: String(pickValue(args, ['permission', 'permission_code'], 'node.info')),
      },
    ],
    progress: progressValue(tool),
    runningText: '正在读取磁盘指标...',
    nodeName: String(pickValue(record, ['node_name', 'hostname', 'node'], pickValue(args, ['node_uuid'], '-'))),
    disks,
    suggestion,
    suggestionTone: warn || failed ? 'warning' : 'normal',
    suggestionIcon: warn || failed ? 'mdi-alert-outline' : 'mdi-check-circle-outline',
  }
}
