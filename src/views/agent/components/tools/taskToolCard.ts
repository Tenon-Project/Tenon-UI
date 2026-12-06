import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { isRecord } from './toolCardUtils.ts'

type TaskToolData = Record<string, any>
type TaskStepStatus = 'completed' | 'running' | 'pending' | 'failed'

export interface TaskStepModel {
  title: string
  status: TaskStepStatus
  label: string
  icon: string
}

interface TaskShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

export interface TaskToolCardModel {
  shell: TaskShellModel
  agentType: string
  description: string
  progress: number
  progressText: string
  taskId: string
  rawTaskId: string
  runtime: string
  steps: TaskStepModel[]
  primaryAction: string
  dangerAction: string
  dangerActionType: 'stop-task' | 'remove-task'
  error: string
}

function nestedArgs(tool: TaskToolData): Record<string, any> {
  const args = isRecord(tool.args) ? tool.args : {}
  return isRecord(args.args) ? args.args : args
}

function displayRecord(tool: TaskToolData): Record<string, any> {
  return isRecord(tool.metadata?.display) ? tool.metadata.display : {}
}

function pickValue(record: Record<string, any>, keys: string[], fallback: unknown = undefined) {
  for (const key of keys) {
    const value = record[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return fallback
}

function normalizedStatus(tool: TaskToolData): ToolStatus {
  const result = isRecord(tool.resultRecord) ? tool.resultRecord : {}
  const raw = String(pickValue(result, ['state', 'status'], tool.status || '')).trim()
  if (raw === 'running' || raw === 'pending' || raw === 'queued') return 'running'
  if (raw === 'failed' || raw === 'error' || raw === 'cancelled') return 'failed'
  if (raw === 'waiting_approval') return 'waiting_approval'
  if (raw === 'idle') return 'idle'
  return tool.status === 'failed' ? 'failed' : tool.status === 'running' ? 'running' : 'completed'
}

function statusLabel(status: ToolStatus) {
  if (status === 'running') return 'agent.workspace.toolStatus.running'
  if (status === 'failed') return 'agent.workspace.toolStatus.failed'
  if (status === 'waiting_approval') return 'agent.workspace.toolStatus.waitingApproval'
  if (status === 'idle') return 'agent.workspace.toolStatus.idle'
  return 'agent.workspace.toolStatus.completed'
}

function numericProgress(value: unknown, status: ToolStatus) {
  const fallback = status === 'completed' ? 100 : status === 'failed' ? 100 : status === 'running' ? 62 : 0
  const number = Number(value ?? fallback)
  if (!Number.isFinite(number)) return fallback
  const normalized = number > 0 && number <= 1 ? number * 100 : number
  return Math.max(0, Math.min(100, Math.round(normalized)))
}

function compactTaskId(taskId: string) {
  if (!taskId) return '-'
  if (taskId.length <= 12) return taskId
  const prefixLength = taskId.startsWith('task-') ? 9 : 10
  return `${taskId.slice(0, prefixLength)}...`
}

function stepLabel(status: TaskStepStatus) {
  if (status === 'completed') return 'agent.workspace.toolStatus.completed'
  if (status === 'running') return 'agent.workspace.toolStatus.running'
  if (status === 'failed') return 'agent.workspace.toolStatus.failed'
  return 'agent.workspace.toolStatus.idle'
}

function stepIcon(status: TaskStepStatus) {
  if (status === 'completed') return 'mdi-check-circle'
  if (status === 'running') return 'mdi-loading'
  if (status === 'failed') return 'mdi-close-circle'
  return 'mdi-circle-outline'
}

function normalizeStepStatus(value: unknown): TaskStepStatus {
  const raw = String(value || '').trim()
  if (raw === 'completed' || raw === 'done' || raw === 'success') return 'completed'
  if (raw === 'running' || raw === 'active' || raw === 'processing') return 'running'
  if (raw === 'failed' || raw === 'error') return 'failed'
  return 'pending'
}

function generatedSteps(status: ToolStatus): TaskStepModel[] {
  const statuses: TaskStepStatus[] = status === 'completed'
    ? ['completed', 'completed', 'completed']
    : status === 'failed'
      ? ['completed', 'completed', 'failed']
      : status === 'running'
        ? ['completed', 'running', 'pending']
        : ['pending', 'pending', 'pending']

  return ['采集指标', '分析日志', '生成建议'].map((title, index) => {
    const stepStatus = statuses[index]
    return {
      title,
      status: stepStatus,
      label: stepLabel(stepStatus),
      icon: stepIcon(stepStatus),
    }
  })
}

function normalizeSteps(value: unknown, status: ToolStatus): TaskStepModel[] {
  if (!Array.isArray(value) || !value.length) return generatedSteps(status)
  return value.filter(isRecord).slice(0, 5).map((step, index) => {
    const stepStatus = normalizeStepStatus(pickValue(step, ['status', 'state'], index === 0 ? 'completed' : 'pending'))
    return {
      title: String(pickValue(step, ['title', 'name', 'label'], `步骤 ${index + 1}`)),
      status: stepStatus,
      label: stepLabel(stepStatus),
      icon: stepIcon(stepStatus),
    }
  })
}

/** 将 agent-core 的 task 工具调用规范化为后台任务卡片模型。 */
export function buildTaskToolCardModel(tool: TaskToolData): TaskToolCardModel {
  const args = nestedArgs(tool)
  const result = isRecord(tool.resultRecord) ? tool.resultRecord : {}
  const display = displayRecord(tool)
  const status = normalizedStatus(tool)
  const progress = numericProgress(pickValue(result, ['progress', 'percent', 'completion'], display.progress), status)
  const agentType = String(pickValue(result, ['subagent_type', 'agent_type'], pickValue(args, ['subagent_type', 'agent_type'], 'diagnose')))
  const description = String(
    pickValue(result, ['description', 'title'], pickValue(args, ['description', 'prompt'], pickValue(display, ['description'], '后台诊断任务')))
  )
  const rawTaskId = String(pickValue(result, ['task_id', 'id'], pickValue(args, ['task_id'], '')))

  return {
    shell: {
      title: String(pickValue(display, ['title'], tool.title || '后台诊断任务')),
      name: String(tool.name || 'task'),
      icon: String(tool.icon || 'mdi-source-branch'),
      status,
      statusLabel: statusLabel(status),
      tone: status === 'failed' ? 'failed' : 'read',
      riskLevel: '',
      duration: String(tool.duration || ''),
    },
    agentType,
    description,
    progress,
    progressText: `${progress}%`,
    taskId: compactTaskId(rawTaskId),
    rawTaskId,
    runtime: String(pickValue(result, ['runtime', 'elapsed', 'elapsed_time'], tool.duration || '-')),
    steps: normalizeSteps(pickValue(result, ['steps', 'stages']), status),
    primaryAction: String(pickValue(display, ['primaryAction'], '查看任务详情')),
    dangerAction: String(pickValue(display, ['dangerAction'], status === 'running' ? '停止任务' : '移除记录')),
    dangerActionType: status === 'running' ? 'stop-task' : 'remove-task',
    error: String(tool.error || pickValue(result, ['error'], status === 'failed' ? pickValue(result, ['message'], '后台任务失败') : '')),
  }
}
