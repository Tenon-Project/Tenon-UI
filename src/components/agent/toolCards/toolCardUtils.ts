export type ToolStatus = 'idle' | 'running' | 'completed' | 'failed' | 'waiting_approval'
export type ToolTone = 'read' | 'write' | 'danger' | 'system' | 'failed'

export interface ToolCallLike {
  id?: string
  call_id?: string
  tool_call_id?: string
  function?: { name?: string }
  name?: string
  tool_name?: string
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
  tone: ToolTone
  summary: string
  raw: ToolCallLike
}

const TITLE_MAP: Record<string, string> = {
  list_nodes: '节点列表',
  list_node_groups: '集群列表',
  get_node_status: '节点状态',
  get_node_performance: '性能趋势',
  create_node: '创建节点',
  update_node: '编辑节点',
  set_node_auth_restrictions: '登录限制',
  reset_node_token: '重置接入密钥',
  delete_node: '删除节点',
  get_monitoring_data: '获取监控数据',
  get_node_alarms: '节点告警',
  get_cluster_summary: '集群摘要',
  get_disk_usage: '磁盘使用',
  get_network_stats: '网络统计',
  get_process_list: '进程列表',
  get_command_result: '命令执行结果',
  get_node_operation_result: '节点操作结果',
  list_command_history: '命令历史',
  list_files: '列出文件',
  read_file: '读取文件',
  list_containers: '列出容器',
  get_container_info: '容器详情',
  list_images: '镜像列表',
  get_container_logs: '容器日志',
  list_compose_projects: 'Compose 项目',
  execute_command: '执行命令',
  upload_file: '上传文件',
  download_file: '下载文件',
  delete_file: '删除文件',
  chmod_file: '修改权限',
  reboot_node: '重启节点',
  shutdown_node: '关闭节点',
  start_container: '启动容器',
  stop_container: '停止容器',
  restart_container: '重启容器',
  remove_container: '删除容器',
  remove_image: '删除镜像',
  compose_up: '启动 Compose',
  compose_down: '停止 Compose',
  task: '后台诊断任务',
}

const ICON_MAP: Record<string, string> = {
  list_nodes: 'mdi-server-network',
  list_node_groups: 'mdi-sitemap-outline',
  get_node_status: 'mdi-server-network-outline',
  get_node_performance: 'mdi-chart-line',
  create_node: 'mdi-server-plus',
  update_node: 'mdi-server-outline',
  set_node_auth_restrictions: 'mdi-shield-lock-outline',
  reset_node_token: 'mdi-key-change',
  delete_node: 'mdi-server-remove',
  get_monitoring_data: 'mdi-pulse',
  get_node_alarms: 'mdi-bell-outline',
  get_cluster_summary: 'mdi-sitemap-outline',
  get_disk_usage: 'mdi-harddisk',
  get_network_stats: 'mdi-lan',
  get_process_list: 'mdi-format-list-bulleted',
  get_command_result: 'mdi-console',
  get_node_operation_result: 'mdi-clipboard-check-outline',
  list_command_history: 'mdi-history',
  list_files: 'mdi-folder-outline',
  read_file: 'mdi-file-document-outline',
  list_containers: 'mdi-cube-outline',
  get_container_info: 'mdi-cube-scan',
  list_images: 'mdi-layers-outline',
  get_container_logs: 'mdi-text-box-search-outline',
  list_compose_projects: 'mdi-docker',
  execute_command: 'mdi-console-line',
  upload_file: 'mdi-cloud-upload-outline',
  download_file: 'mdi-cloud-download-outline',
  delete_file: 'mdi-file-remove-outline',
  chmod_file: 'mdi-shield-key-outline',
  reboot_node: 'mdi-power',
  shutdown_node: 'mdi-power-off',
  start_container: 'mdi-play-circle-outline',
  stop_container: 'mdi-stop-circle-outline',
  restart_container: 'mdi-restart',
  remove_container: 'mdi-delete-outline',
  remove_image: 'mdi-delete-variant',
  compose_up: 'mdi-play-network-outline',
  compose_down: 'mdi-stop-circle-outline',
  task: 'mdi-source-branch',
}

const STATUS_LABELS: Record<ToolStatus, string> = {
  idle: '待执行',
  running: '执行中',
  completed: '已完成',
  failed: '执行失败',
  waiting_approval: '等待审批',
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

export function formatValue(value: unknown) {
  if (value === undefined || value === null || value === '') return '-'
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '-'
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return `${value.length} 项`
  if (isRecord(value)) return JSON.stringify(value)
  return String(value)
}

export function formatPercent(value: unknown, fallback = 0) {
  const number = Number(value ?? fallback)
  if (!Number.isFinite(number)) return '0%'
  const normalized = number <= 1 && number > 0 ? number * 100 : number
  return `${Math.round(normalized)}%`
}

export function numericPercent(value: unknown, fallback = 0) {
  const number = Number(value ?? fallback)
  if (!Number.isFinite(number)) return 0
  const normalized = number <= 1 && number > 0 ? number * 100 : number
  return Math.max(0, Math.min(100, Math.round(normalized)))
}

export function pickValue(record: Record<string, any>, keys: string[], fallback: unknown = undefined) {
  for (const key of keys) {
    const value = record[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return fallback
}

export function asArray(value: unknown): Record<string, any>[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRecord)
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
  const result = normalizeResult(metadata)
  const resultRecord = isRecord(result) ? result : {}
  const args = isRecord(metadata.args) ? metadata.args : (isRecord(call.args) ? call.args : (isRecord(call.arguments) ? call.arguments : {}))
  const status = normalizeStatus(call, metadata, resultRecord)
  const riskLevel = String(metadata.risk_level || resultRecord.risk_level || '')
  const title = String(metadata.description || TITLE_MAP[key] || rawName)
  const error = String(metadata.error || resultRecord.error || (status === 'failed' ? resultRecord.message || '' : '') || '')
  const callId = String(call.call_id || call.tool_call_id || call.id || `${key}-${index}`)

  return {
    id: String(call.id || callId),
    callId,
    name: rawName,
    key,
    title,
    icon: String(metadata.icon || ICON_MAP[key] || 'mdi-wrench-outline'),
    status,
    statusLabel: STATUS_LABELS[status] || STATUS_LABELS.completed,
    duration: formatDuration(call.duration, call.duration_ms),
    args,
    result,
    resultRecord,
    metadata,
    error,
    riskLevel,
    tone: normalizeTone(status, riskLevel),
    summary: String(resultRecord.summary || resultRecord.message || ''),
    raw: call,
  }
}
