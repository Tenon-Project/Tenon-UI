import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { isRecord, jsonPreview, pickValue } from './toolCardUtils.ts'

type DockerOperationToolData = Record<string, any>
type DockerOperationMode = 'approval' | 'running' | 'dispatched' | 'result' | 'failed'

interface DockerOperationShellModel {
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

interface DockerOperationRowModel {
  key: string
  icon: string
  label: string
  value: string
  monospace?: boolean
}

interface DockerOperationActionModel {
  key: string
  type: string
  label: string
  icon: string
  data: Record<string, unknown>
  tone?: 'primary' | 'danger'
}

interface DockerOperationMeta {
  title: string
  icon: string
  targetLabel: string
  targetKeys: string[]
  riskLevel: 'read' | 'write' | 'danger'
  pendingText: string
}

export interface DockerOperationCardModel {
  shell: DockerOperationShellModel
  mode: DockerOperationMode
  approval: boolean
  running: boolean
  failed: boolean
  dispatched: boolean
  requestRows: DockerOperationRowModel[]
  progress: number
  runningText: string
  resultTitle: string
  resultText: string
  resultPreview: string
  errorTitle: string
  errorText: string
  requestId: string
  nodeUuid: string
  deadlineLabel: string
  rejectLabel: string
  approveLabel: string
  actions: DockerOperationActionModel[]
}

const OPERATION_META: Record<string, DockerOperationMeta> = {
  get_container_info: {
    title: '容器详情',
    icon: 'mdi-cube-scan',
    targetLabel: '容器',
    targetKeys: ['container_id', 'container', 'name'],
    riskLevel: 'read',
    pendingText: '正在请求节点 Docker 容器详情...',
  },
  list_images: {
    title: '镜像列表',
    icon: 'mdi-layers-outline',
    targetLabel: '范围',
    targetKeys: [],
    riskLevel: 'read',
    pendingText: '正在请求节点 Docker 镜像列表...',
  },
  start_container: {
    title: '启动容器',
    icon: 'mdi-play-circle-outline',
    targetLabel: '容器',
    targetKeys: ['container_id', 'container', 'name'],
    riskLevel: 'write',
    pendingText: '正在下发容器启动请求...',
  },
  stop_container: {
    title: '停止容器',
    icon: 'mdi-stop-circle-outline',
    targetLabel: '容器',
    targetKeys: ['container_id', 'container', 'name'],
    riskLevel: 'write',
    pendingText: '正在下发容器停止请求...',
  },
  restart_container: {
    title: '重启容器',
    icon: 'mdi-restart',
    targetLabel: '容器',
    targetKeys: ['container_id', 'container', 'name'],
    riskLevel: 'write',
    pendingText: '正在下发容器重启请求...',
  },
  remove_container: {
    title: '删除容器',
    icon: 'mdi-delete-outline',
    targetLabel: '容器',
    targetKeys: ['container_id', 'container', 'name'],
    riskLevel: 'danger',
    pendingText: '正在下发容器删除请求...',
  },
  remove_image: {
    title: '删除镜像',
    icon: 'mdi-delete-variant',
    targetLabel: '镜像',
    targetKeys: ['image_id', 'image', 'image_name'],
    riskLevel: 'danger',
    pendingText: '正在下发镜像删除请求...',
  },
  get_container_logs: {
    title: '容器日志',
    icon: 'mdi-text-box-search-outline',
    targetLabel: '容器',
    targetKeys: ['container_id', 'container', 'name'],
    riskLevel: 'read',
    pendingText: '正在请求节点 Docker 容器日志...',
  },
  list_compose_projects: {
    title: 'Compose 项目',
    icon: 'mdi-docker',
    targetLabel: '范围',
    targetKeys: [],
    riskLevel: 'read',
    pendingText: '正在请求节点 Compose 项目列表...',
  },
  compose_up: {
    title: '启动 Compose',
    icon: 'mdi-play-network-outline',
    targetLabel: '项目',
    targetKeys: ['project_name', 'project'],
    riskLevel: 'write',
    pendingText: '正在下发 Compose 启动请求...',
  },
  compose_down: {
    title: '停止 Compose',
    icon: 'mdi-stop-circle-outline',
    targetLabel: '项目',
    targetKeys: ['project_name', 'project'],
    riskLevel: 'danger',
    pendingText: '正在下发 Compose 停止请求...',
  },
}

function operationMeta(tool: DockerOperationToolData): DockerOperationMeta {
  return OPERATION_META[String(tool.key || '')] || {
    title: String(tool.title || 'Docker 操作'),
    icon: String(tool.icon || 'mdi-docker'),
    targetLabel: '目标',
    targetKeys: ['container_id', 'image_id', 'project_name'],
    riskLevel: 'read',
    pendingText: '正在请求节点 Docker 操作...',
  }
}

function progressValue(tool: DockerOperationToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 54))
  if (!Number.isFinite(number)) return 54
  return Math.max(0, Math.min(100, Math.round(number)))
}

function deadlineLabel(tool: DockerOperationToolData) {
  const seconds = Number(pickValue(tool.metadata || {}, ['expires_in_seconds', 'ttl_seconds'], NaN))
  if (!Number.isFinite(seconds) || seconds <= 0) return '4:58 后自动拒绝'
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return `${minutes}:${String(rest).padStart(2, '0')} 后自动拒绝`
}

function unwrapResult(record: Record<string, any>): Record<string, any> {
  const candidates = [
    record.result?.result,
    record.result,
    record,
  ]
  const candidate = candidates.find(isRecord)
  return isRecord(candidate) ? candidate : {}
}

function requestId(record: Record<string, any>) {
  const unwrapped = unwrapResult(record)
  return String(pickValue(record, ['request_id'], pickValue(unwrapped, ['request_id'], '')))
}

function nodeUuid(args: Record<string, any>, record: Record<string, any>) {
  const unwrapped = unwrapResult(record)
  return String(pickValue(args, ['node_uuid', 'uuid', 'node'], pickValue(record, ['node_uuid', 'uuid'], pickValue(unwrapped, ['node_uuid', 'uuid'], ''))))
}

function targetValue(args: Record<string, any>, meta: DockerOperationMeta) {
  if (!meta.targetKeys.length) return 'Docker'
  return String(pickValue(args, meta.targetKeys, '-'))
}

function optionRows(tool: DockerOperationToolData, args: Record<string, any>): DockerOperationRowModel[] {
  const key = String(tool.key || '')
  const rows: DockerOperationRowModel[] = []
  if (key === 'remove_container') {
    rows.push({ key: 'force', icon: 'mdi-shield-alert-outline', label: '强制删除', value: args.force ? '是' : '否' })
  }
  if (key === 'get_container_logs') {
    rows.push({ key: 'tail', icon: 'mdi-format-list-numbered', label: '日志行数', value: String(pickValue(args, ['tail'], 100)) })
  }
  return rows
}

function failed(tool: DockerOperationToolData, record: Record<string, any>) {
  const unwrapped = unwrapResult(record)
  return tool.status === 'failed' || unwrapped.ok === false || Boolean(tool.error || record.error || unwrapped.error || unwrapped.reason)
}

function dispatched(record: Record<string, any>, id: string) {
  const unwrapped = unwrapResult(record)
  const status = String(pickValue(record, ['status', 'state'], pickValue(unwrapped, ['status', 'state'], ''))).toLowerCase()
  return Boolean(id) && ['dispatched', 'queued', 'pending'].includes(status)
}

function modeFor(tool: DockerOperationToolData, record: Record<string, any>, id: string): DockerOperationMode {
  const status = String(tool.status || '')
  if (status === 'waiting_approval') return 'approval'
  if (status === 'running') return 'running'
  if (failed(tool, record)) return 'failed'
  if (dispatched(record, id)) return 'dispatched'
  return 'result'
}

function statusLabel(tool: DockerOperationToolData, mode: DockerOperationMode) {
  if (mode === 'approval') return '等待审批'
  if (mode === 'running') return '调用中'
  if (mode === 'failed') return String(tool.statusLabel || '执行失败')
  if (mode === 'dispatched') return '已下发'
  return String(tool.statusLabel || '已完成')
}

function resultText(mode: DockerOperationMode, record: Record<string, any>) {
  const unwrapped = unwrapResult(record)
  if (mode === 'dispatched') return String(pickValue(record, ['message'], '节点异步操作已下发，请查询节点回包结果。'))
  return String(pickValue(unwrapped, ['message', 'summary'], pickValue(record, ['message', 'summary'], '节点已返回 Docker 操作结果。')))
}

function resultPreview(mode: DockerOperationMode, record: Record<string, any>) {
  if (mode === 'approval' || mode === 'running' || mode === 'dispatched') return ''
  return jsonPreview(unwrapResult(record), 900)
}

function buildActions(mode: DockerOperationMode, tool: DockerOperationToolData, id: string, node: string, preview: string): DockerOperationActionModel[] {
  const actions: DockerOperationActionModel[] = []
  if (mode === 'approval') return actions
  if (id && (mode === 'dispatched' || mode === 'running')) {
    actions.push({
      key: 'query',
      type: 'query-node-result',
      label: '查询节点结果',
      icon: 'mdi-database-search-outline',
      data: { requestId: id, nodeUuid: node },
      tone: 'primary',
    })
  }
  if (node) {
    actions.push({
      key: 'docker',
      type: 'open-node-docker',
      label: '打开 Docker 面板',
      icon: 'mdi-open-in-new',
      data: { requestId: id, nodeUuid: node },
    })
  }
  if (preview) {
    actions.push({
      key: 'copy',
      type: 'copy',
      label: tool.key === 'get_container_logs' ? '复制日志' : '复制结果',
      icon: 'mdi-content-copy',
      data: { text: preview },
    })
  }
  return actions
}

/** 将 Docker/Compose 运维工具调用规范化为可审批、可查询、可跳转的操作卡片模型。 */
export function buildDockerOperationCardModel(tool: DockerOperationToolData): DockerOperationCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const meta = operationMeta(tool)
  const id = requestId(record)
  const node = nodeUuid(args, record)
  const mode = modeFor(tool, record, id)
  const preview = resultPreview(mode, record)
  const riskLevel = String(tool.riskLevel || tool.metadata?.risk_level || meta.riskLevel)
  const shellStatus: ToolStatus = mode === 'approval' ? 'waiting_approval' : mode === 'running' ? 'running' : mode === 'failed' ? 'failed' : 'completed'
  const shellTone: ToolTone = mode === 'failed' ? 'failed' : mode === 'approval' ? (riskLevel as ToolTone) : 'read'

  return {
    shell: {
      title: String(tool.title || meta.title),
      name: String(tool.name || tool.key || 'docker_operation'),
      icon: String(tool.icon || meta.icon),
      status: shellStatus,
      statusLabel: statusLabel(tool, mode),
      tone: shellTone,
      riskLevel: mode === 'approval' ? riskLevel : mode === 'result' || mode === 'dispatched' ? '' : riskLevel,
      duration: String(tool.duration || ''),
      statusTone: mode === 'dispatched' || mode === 'result' ? 'success' : '',
    },
    mode,
    approval: mode === 'approval',
    running: mode === 'running',
    failed: mode === 'failed',
    dispatched: mode === 'dispatched',
    requestRows: [
      { key: 'node', icon: 'mdi-server-network', label: '节点', value: node || '-' },
      { key: 'target', icon: meta.icon, label: meta.targetLabel, value: targetValue(args, meta), monospace: true },
      ...optionRows(tool, args),
    ],
    progress: progressValue(tool),
    runningText: meta.pendingText,
    resultTitle: mode === 'dispatched' ? '请求已下发' : '操作结果',
    resultText: resultText(mode, record),
    resultPreview: preview,
    errorTitle: 'Docker 操作失败',
    errorText: String(tool.error || record.error || unwrapResult(record).error || unwrapResult(record).reason || '节点 Docker 管理器暂未返回结果'),
    requestId: id || '-',
    nodeUuid: node,
    deadlineLabel: deadlineLabel(tool),
    rejectLabel: '拒绝',
    approveLabel: meta.riskLevel === 'read' ? '确认执行' : '批准执行',
    actions: buildActions(mode, tool, id, node, preview),
  }
}
