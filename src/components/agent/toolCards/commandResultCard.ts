import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { jsonPreview, pickValue } from './toolCardUtils.ts'

type CommandResultToolData = Record<string, any>

interface CommandResultShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

interface TerminalLine {
  text: string
  command: boolean
}

interface CommandResultRequestRow {
  icon: string
  label: string
  value: string
}

interface CommandResultCardModel {
  shell: CommandResultShellModel
  running: boolean
  requestRows: CommandResultRequestRow[]
  runningText: string
  progress: number
  taskId: string
  taskPreview: string
  target: string
  successLabel: string
  output: string
  terminalLines: TerminalLine[]
  tooBigLabel: string
  copyLabel: string
  logLabel: string
}

function compactTaskId(taskId: string) {
  if (taskId.length <= 10) return taskId
  return `${taskId.slice(0, 8)}...`
}

function normalizeStatus(tool: CommandResultToolData) {
  return (tool.status || 'completed') as ToolStatus
}

function normalizeOutput(tool: CommandResultToolData, result: Record<string, any>) {
  const lines = pickValue(result, ['output_lines', 'lines'], undefined)
  if (Array.isArray(lines)) return lines.map((line) => String(line)).join('\n').trim()

  const stdout = pickValue(result, ['stdout', 'output', 'log', 'result'], '')
  const stderr = pickValue(result, ['stderr', 'error_output'], '')
  if (stdout || stderr) return `${stdout || ''}${stderr ? `\n${stderr}` : ''}`.trim()

  const preview = Object.keys(result).length ? jsonPreview(result, 1200) : jsonPreview(tool.result, 1200)
  return preview || '$ command\n暂无输出'
}

function terminalLines(output: string): TerminalLine[] {
  return output.split('\n').map((text) => ({
    text,
    command: text.trim().startsWith('$'),
  }))
}

function successLabel(result: Record<string, any>) {
  const success = pickValue(result, ['success_count', 'succeeded', 'success_nodes'], '')
  const total = pickValue(result, ['total_count', 'total', 'node_count'], '')
  if (success !== '' && total !== '') return `${success} / ${total} 成功`
  return String(pickValue(result, ['status_label', 'state_label', 'status', 'state'], '结果就绪'))
}

function progressValue(tool: CommandResultToolData) {
  const result = tool.resultRecord || {}
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], pickValue(result, ['progress', 'percent'], 67)))
  if (!Number.isFinite(number)) return 67
  return Math.max(0, Math.min(100, Math.round(number)))
}

/** 将命令结果工具回包规范化为终端输出结果卡片展示模型。 */
export function buildCommandResultCardModel(tool: CommandResultToolData): CommandResultCardModel {
  const result = tool.resultRecord || {}
  const args = tool.args || {}
  const status = normalizeStatus(tool)
  const running = status === 'running'
  const output = running ? '' : normalizeOutput(tool, result)
  const taskId = String(pickValue(result, ['task_uuid', 'task_id', 'id'], pickValue(args, ['task_uuid', 'task_id'], '-')))

  return {
    shell: {
      title: String(tool.title || (running ? '获取命令结果' : '命令执行结果')),
      name: String(tool.name || 'get_command_result'),
      icon: String(tool.icon || 'mdi-console'),
      status,
      statusLabel: String(tool.statusLabel || (running ? '调用中' : status === 'failed' ? '执行失败' : '已完成')),
      tone: status === 'failed' ? 'failed' : ((tool.tone || 'read') as ToolTone),
      riskLevel: running ? '' : String(tool.riskLevel || 'read'),
      duration: String(tool.duration || ''),
    },
    running,
    requestRows: [
      {
        icon: 'mdi-clipboard-account-outline',
        label: '任务 UUID',
        value: compactTaskId(taskId),
      },
    ],
    runningText: '正在读取任务状态与输出...',
    progress: progressValue(tool),
    taskId,
    taskPreview: compactTaskId(taskId),
    target: String(pickValue(result, ['target', 'group_name', 'node_name'], pickValue(args, ['target', 'group_name', 'node_uuid'], '目标主机'))),
    successLabel: successLabel(result),
    output,
    terminalLines: terminalLines(output),
    tooBigLabel: result.too_big ? '输出已截断' : '',
    copyLabel: '复制输出',
    logLabel: '查看完整日志',
  }
}
