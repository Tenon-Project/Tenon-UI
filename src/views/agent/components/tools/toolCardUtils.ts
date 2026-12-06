export type ToolStatus = 'idle' | 'running' | 'completed' | 'failed' | 'waiting_approval'
export type ToolTone = 'read' | 'write' | 'danger' | 'system' | 'failed'

export interface ToolCallLike {
  id?: string
  call_id?: string
  tool_call_id?: string
  function?: { name?: string }
  name?: string
  tool_name?: string
  source_plugin_id?: string
  args?: Record<string, unknown>
  arguments?: Record<string, unknown>
  metadata?: Record<string, unknown>
  duration?: string | number
  duration_ms?: number
  status?: string
}

export interface ToolCardData {
  id: string
  callId: string
  name: string
  key: string
  title: string
  icon: string
  status: ToolStatus
  statusLabel: string
  duration: string
  args: Record<string, unknown>
  result: unknown
  resultRecord: Record<string, any>
  metadata: Record<string, any>
  error: string
  riskLevel: string
  sourcePluginId: string
  tone: ToolTone
  summary: string
  raw: ToolCallLike
}

/** 状态标签的 i18n 键；具体文案由渲染层按当前语言解析。 */
const STATUS_LABEL_KEYS: Record<ToolStatus, string> = {
  idle: 'agent.workspace.toolStatus.idle',
  running: 'agent.workspace.toolStatus.running',
  completed: 'agent.workspace.toolStatus.completed',
  failed: 'agent.workspace.toolStatus.failed',
  waiting_approval: 'agent.workspace.toolStatus.waitingApproval',
}

export function isRecord(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function formatDuration(duration?: string | number, durationMs?: number) {
  if (typeof duration === 'string' && duration.trim()) return duration
  if (typeof duration === 'number' && Number.isFinite(duration)) return `${duration.toFixed(2)}s`
  if (typeof durationMs === 'number' && Number.isFinite(durationMs)) return `${(durationMs / 1000).toFixed(2)}s`
  return ''
}

/**
 * 把工具参数值格式化为可读文本。
 *
 * @param value 工具参数或结果的原始值。
 * @param labels 布尔与计数的本地化文案；缺省时按通用形式输出。
 * @returns 展示用字符串。
 */
export function formatValue(
  value: unknown,
  labels: { yes?: string; no?: string; itemCount?: (count: number) => string } = {},
) {
  if (value === undefined || value === null || value === '') return '-'
  if (typeof value === 'boolean') return value ? (labels.yes || 'true') : (labels.no || 'false')
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '-'
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return labels.itemCount ? labels.itemCount(value.length) : String(value.length)
  if (isRecord(value)) return JSON.stringify(value)
  return String(value)
}

export function jsonPreview(value: unknown, maxLength = 900) {
  if (value === undefined || value === null || value === '') return ''
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text
}

function normalizeResult(metadata: Record<string, any>) {
  const result = metadata.result
  if (isRecord(result) && isRecord(result.result)) return result.result
  return result
}

function normalizeStatus(call: ToolCallLike, metadata: Record<string, any>, resultRecord: Record<string, any>): ToolStatus {
  const raw = String(call.status || metadata.status || resultRecord.status || '').trim()
  if (raw === 'waiting_approval' || raw === 'pending_approval') return 'waiting_approval'
  if (raw === 'running' || raw === 'pending' || raw === 'queued') return 'running'
  if (raw === 'failed' || raw === 'error' || raw === 'cancelled' || raw === 'expired' || raw === 'rejected') return 'failed'
  if (raw === 'idle') return 'idle'
  if (resultRecord.success === false || metadata.error) return 'failed'
  return 'completed'
}

function normalizeTone(status: ToolStatus, riskLevel: string): ToolTone {
  if (status === 'failed') return 'failed'
  if (riskLevel === 'system') return 'system'
  if (riskLevel === 'danger') return 'danger'
  if (riskLevel === 'write') return 'write'
  return 'read'
}

export function normalizeToolCall(call: ToolCallLike, index = 0): ToolCardData {
  const rawName = call.function?.name || call.name || call.tool_name || `tool_${index + 1}`
  const key = rawName.replace(/^.*\//, '')
  const metadata = isRecord(call.metadata) ? call.metadata : {}
  const display = isRecord(metadata.display) ? metadata.display : {}
  const result = normalizeResult(metadata)
  const resultRecord = isRecord(result) ? result : {}
  const args = isRecord(metadata.args)
    ? metadata.args
    : isRecord(call.args)
      ? call.args
      : isRecord(call.arguments)
        ? call.arguments
        : {}
  const status = normalizeStatus(call, metadata, resultRecord)
  const riskLevel = String(metadata.risk_level || resultRecord.risk_level || '')
  const title = String(display.title || metadata.description || rawName)
  const error = String(metadata.error || resultRecord.error || (status === 'failed' ? resultRecord.message || '' : '') || '')
  const callId = String(call.call_id || call.tool_call_id || call.id || `${key}-${index}`)
  const sourcePluginId = String(call.source_plugin_id || metadata.source_plugin_id || resultRecord.source_plugin_id || '')

  return {
    id: String(call.id || callId),
    callId,
    name: rawName,
    key,
    title,
    icon: String(metadata.icon || 'mdi-wrench-outline'),
    status,
    statusLabel: STATUS_LABEL_KEYS[status] || STATUS_LABEL_KEYS.completed,
    duration: formatDuration(call.duration, call.duration_ms),
    args,
    result,
    resultRecord,
    metadata,
    error,
    riskLevel,
    sourcePluginId,
    tone: normalizeTone(status, riskLevel),
    summary: String(resultRecord.summary || resultRecord.message || ''),
    raw: call,
  }
}
