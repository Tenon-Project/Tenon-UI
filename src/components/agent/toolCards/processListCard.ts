import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, pickValue } from './toolCardUtils.ts'

type ProcessListToolData = Record<string, any>
type SummaryTone = 'normal' | 'failed'

interface ProcessListShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

interface ProcessRowModel {
  id: string
  pid: string
  name: string
  cpu: string
  memory: string
}

interface ProcessListRequestRowModel {
  icon: string
  label: string
  value: string
}

interface ProcessListCardModel {
  shell: ProcessListShellModel
  running: boolean
  requestRows: ProcessListRequestRowModel[]
  progress: number
  runningText: string
  processes: ProcessRowModel[]
  total: number
  sortLabel: string
  summary: string
  summaryTone: SummaryTone
  emptyLabel: string
}

const SORT_LABELS: Record<string, string> = {
  cpu: 'CPU',
  memory: '内存',
  mem: '内存',
  pid: 'PID',
}

const REQUEST_SORT_LABELS: Record<string, string> = {
  cpu: 'CPU 使用率',
  memory: '内存使用率',
  mem: '内存使用率',
  pid: 'PID',
}

function usageText(value: unknown) {
  const number = Number(value ?? 0)
  if (!Number.isFinite(number)) return '0%'
  const percent = number > 0 && number <= 1 ? number * 100 : number
  const rounded = Math.round(percent * 10) / 10
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`
}

function sortLabel(value: unknown) {
  const normalized = String(value || 'cpu').toLowerCase()
  return `按 ${SORT_LABELS[normalized] || normalized.toUpperCase()} 排序`
}

function requestSortLabel(value: unknown) {
  const normalized = String(value || 'cpu').toLowerCase()
  return REQUEST_SORT_LABELS[normalized] || normalized.toUpperCase()
}

function progressValue(tool: ProcessListToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 49))
  if (!Number.isFinite(number)) return 49
  return Math.max(0, Math.min(100, Math.round(number)))
}

/** 将进程列表工具结果规范化为进程表格卡片展示模型。 */
export function buildProcessListCardModel(tool: ProcessListToolData): ProcessListCardModel {
  const record = tool.resultRecord || {}
  const args = tool.args || {}
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const failed = status === 'failed'
  const rows = asArray(pickValue(record, ['processes', 'items', 'data'], []))
  const total = Number(pickValue(record, ['total', 'count'], rows.length)) || 0
  const processes = running ? [] : rows.slice(0, 4).map((item, index) => {
    const pid = String(pickValue(item, ['pid', 'id'], '-'))
    return {
      id: String(item.id || pid || index),
      pid,
      name: String(pickValue(item, ['name', 'process', 'command', 'cmd'], '-')),
      cpu: usageText(pickValue(item, ['cpu', 'cpu_percent', 'cpu_usage'], 0)),
      memory: usageText(pickValue(item, ['memory', 'mem', 'memory_percent', 'memory_usage'], 0)),
    }
  })

  return {
    shell: {
      title: String(tool.title || (running ? '获取进程列表' : '进程列表')),
      name: String(tool.name || 'get_process_list'),
      icon: String(tool.icon || 'mdi-format-list-bulleted'),
      status,
      statusLabel: String(tool.statusLabel || (running ? '调用中' : failed ? '执行失败' : '已完成')),
      tone: (tool.tone || (failed ? 'failed' : 'read')) as ToolTone,
      riskLevel: running ? '' : tool.riskLevel,
      duration: String(tool.duration || ''),
    },
    running,
    requestRows: [
      {
        icon: 'mdi-server-network',
        label: '节点',
        value: String(pickValue(args, ['node_name', 'node_uuid', 'node'], pickValue(record, ['node_name', 'hostname', 'node'], '-'))),
      },
      {
        icon: 'mdi-sort-ascending',
        label: '排序',
        value: requestSortLabel(pickValue(args, ['sort_by'], pickValue(record, ['sort_by'], 'cpu'))),
      },
      {
        icon: 'mdi-pound',
        label: '数量限制',
        value: String(pickValue(args, ['limit', 'count', 'top'], 20)),
      },
    ],
    progress: progressValue(tool),
    runningText: '正在读取进程列表...',
    processes,
    total: running ? 0 : total,
    sortLabel: sortLabel(pickValue(args, ['sort_by'], pickValue(record, ['sort_by'], 'cpu'))),
    summary: failed
      ? String(tool.error || tool.summary || record.message || '进程数据暂不可用')
      : running
        ? ''
        : `共 ${total} 个进程，仅展示前 ${processes.length} 项`,
    summaryTone: failed ? 'failed' : 'normal',
    emptyLabel: '没有进程数据',
  }
}
