import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, pickValue } from './toolCardUtils.ts'
import { formatBrowserDateTime } from '@/shared/time/datetime'

type CommandHistoryToolData = Record<string, any>
type HistoryTone = 'running' | 'completed' | 'failed'

interface CommandHistoryShellModel {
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

interface CommandHistoryRequestRow {
  icon: string
  label: string
  value: string
}

interface CommandHistoryTaskRow {
  id: string
  rawTaskUuid: string
  taskUuid: string
  time: string
  groupName: string
  command: string
  status: string
  tone: HistoryTone
}

export interface CommandHistoryCardModel {
  shell: CommandHistoryShellModel
  running: boolean
  failed: boolean
  requestRows: CommandHistoryRequestRow[]
  runningText: string
  progress: number
  tasks: CommandHistoryTaskRow[]
  total: number
  emptyLabel: string
  errorTitle: string
  footerText: string
}

function compactText(value: string, maxLength = 34) {
  if (value.length <= maxLength) return value
  return `${value.slice(0, Math.max(0, maxLength - 3))}...`
}

function taskStatusLabel(value: unknown) {
  const normalized = String(value || 'unknown').toLowerCase()
  const map: Record<string, string> = {
    running: '执行中',
    queued: '排队中',
    pending: '排队中',
    completed: '已完成',
    success: '已完成',
    failed: '失败',
    unknown: '未知',
  }
  return map[normalized] || String(value || '未知')
}

function taskTone(value: unknown): HistoryTone {
  const normalized = String(value || '').toLowerCase()
  if (['running', 'queued', 'pending'].includes(normalized)) return 'running'
  if (['failed', 'error'].includes(normalized)) return 'failed'
  return 'completed'
}

function timeLabel(value: unknown) {
  const text = String(value || '-')
  return formatBrowserDateTime(text, {
    year: undefined,
    month: undefined,
    day: undefined,
    hour: '2-digit',
    minute: '2-digit',
    second: undefined,
    hourCycle: 'h23',
  }) || text
}

function progressValue(tool: CommandHistoryToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 68))
  if (!Number.isFinite(number)) return 68
  return Math.max(0, Math.min(100, Math.round(number)))
}

/** 将 list_command_history 工具回包规范化为命令历史卡片展示模型。 */
export function buildCommandHistoryCardModel(tool: CommandHistoryToolData): CommandHistoryCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const failed = status === 'failed'
  const rawTasks = running ? [] : asArray(pickValue(record, ['tasks', 'items', 'data'], []))
  const tasks = rawTasks.slice(0, 5).map((task, index) => {
    const taskUuid = String(pickValue(task, ['task_uuid', 'task_id', 'uuid', 'id'], '-'))
    const command = String(pickValue(task, ['shell', 'command', 'cmd'], '-'))
    const rawStatus = pickValue(task, ['status', 'phase', 'state'], 'unknown')
    return {
      id: `${taskUuid}-${index}`,
      rawTaskUuid: taskUuid,
      taskUuid: compactText(taskUuid, 16),
      time: timeLabel(pickValue(task, ['time', 'timestamp', 'created_at'], '-')),
      groupName: String(pickValue(task, ['group_name', 'target', 'node_group'], pickValue(record, ['group_name'], '生产集群'))),
      command: compactText(command, 42),
      status: taskStatusLabel(rawStatus),
      tone: taskTone(rawStatus),
    }
  })
  const total = Number(pickValue(record, ['total', 'count'], tasks.length)) || 0

  return {
    shell: {
      title: String(tool.title || (running ? '列出命令历史' : '命令历史')),
      name: String(tool.name || 'list_command_history'),
      icon: String(tool.icon || 'mdi-history'),
      status,
      statusLabel: String(tool.statusLabel || (running ? '调用中' : failed ? '执行失败' : '已完成')),
      tone: failed ? 'failed' : ((tool.tone || 'read') as ToolTone),
      riskLevel: '',
      duration: String(tool.duration || ''),
      statusTone: !running && !failed ? 'success' : '',
    },
    running,
    failed,
    requestRows: [
      {
        icon: 'mdi-account-group-outline',
        label: '节点组',
        value: String(pickValue(args, ['group_name', 'target_name'], pickValue(record, ['group_name'], '生产集群'))),
      },
      {
        icon: 'mdi-format-list-numbered',
        label: '数量限制',
        value: String(pickValue(args, ['limit', 'count'], 20)),
      },
      {
        icon: 'mdi-shield-key-outline',
        label: '权限',
        value: String(pickValue(args, ['permission', 'permission_code'], 'command.read')),
      },
    ],
    runningText: '正在查询历史任务...',
    progress: progressValue(tool),
    tasks,
    total: running ? 0 : total,
    emptyLabel: '暂无命令历史',
    errorTitle: String(tool.error || pickValue(record, ['message', 'error'], '命令历史读取失败')),
    footerText: running ? '' : failed ? '命令历史读取失败' : `共 ${total} 条记录`,
  }
}
