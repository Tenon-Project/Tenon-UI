import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, isRecord, pickValue } from './toolCardUtils.ts'

type ListContainersToolData = Record<string, any>
type ListContainersMode = 'running' | 'result' | 'dispatched' | 'failed'

interface ListContainersShellModel {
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

export interface ContainerRowModel {
  id: string
  name: string
  image: string
  status: string
  statusTone: 'running' | 'stopped' | 'paused' | 'other'
  ports: string
}

interface RequestRowModel {
  key: string
  icon: string
  label: string
  value: string
}

export interface ListContainersCardModel {
  shell: ListContainersShellModel
  mode: ListContainersMode
  running: boolean
  failed: boolean
  dispatched: boolean
  nodeUuid: string
  requestRows: RequestRowModel[]
  progress: number
  runningText: string
  containers: ContainerRowModel[]
  total: number
  runningCount: number
  stoppedCount: number
  footerText: string
  actionLabel: string
  errorTitle: string
  reason: string
  requestId: string
  dispatchedText: string
}

function progressValue(tool: ListContainersToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 58))
  if (!Number.isFinite(number)) return 58
  return Math.max(0, Math.min(100, Math.round(number)))
}

function unwrapDockerResult(record: Record<string, any>): Record<string, any> {
  const candidates = [
    record?.result?.result,
    record?.result,
    record,
  ]
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return { containers: candidate }
    if (!isRecord(candidate)) continue
    if (
      Array.isArray(candidate.data)
      && (candidate.ok !== undefined || candidate.total !== undefined || candidate.count !== undefined)
    ) return { ...candidate, containers: candidate.data }
    if (Array.isArray(candidate.containers) || candidate.ok !== undefined) return candidate
  }
  return {}
}

function containerRows(record: Record<string, any>) {
  const unwrapped = unwrapDockerResult(record)
  return asArray(unwrapped.containers)
}

function requestId(record: Record<string, any>) {
  return String(
    pickValue(record, ['request_id'], pickValue(record.result || {}, ['request_id'], pickValue(record.result?.result || {}, ['request_id'], ''))),
  )
}

function nodeUuid(args: Record<string, any>, record: Record<string, any>) {
  const unwrapped = unwrapDockerResult(record)
  return String(pickValue(args, ['node_uuid', 'nodeUuid', 'uuid'], pickValue(record, ['node_uuid', 'nodeUuid', 'uuid'], pickValue(unwrapped, ['node_uuid', 'nodeUuid', 'uuid'], ''))))
}

function statusTone(value: unknown): ContainerRowModel['statusTone'] {
  const text = String(value || '').toLowerCase()
  if (text.includes('running') || text.includes('up')) return 'running'
  if (text.includes('paused')) return 'paused'
  if (text.includes('exited') || text.includes('dead') || text.includes('created')) return 'stopped'
  return 'other'
}

function statusLabel(value: unknown) {
  const tone = statusTone(value)
  if (tone === 'running') return '运行中'
  if (tone === 'paused') return '暂停'
  if (tone === 'stopped') return '已停止'
  return String(value || '未知')
}

function formatPorts(value: unknown) {
  if (!value) return '-'
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.length ? value.join(', ') : '-'
  if (!isRecord(value)) return String(value)
  const parts = Object.entries(value).flatMap(([containerPort, bindings]) => {
    const bound = Array.isArray(bindings) ? bindings : []
    if (bound.length === 0) return [containerPort]
    return bound.map((item) => {
      const hostIp = String((item as Record<string, any>).HostIp || '').replace('0.0.0.0', '')
      const hostPort = String((item as Record<string, any>).HostPort || '')
      return `${hostIp ? `${hostIp}:` : ''}${hostPort}->${containerPort}`
    })
  })
  return parts.length ? parts.join(', ') : '-'
}

function normalizeContainers(record: Record<string, any>): ContainerRowModel[] {
  return containerRows(record).slice(0, 4).map((container, index) => {
    const status = pickValue(container, ['status', 'state'], 'unknown')
    const name = String(pickValue(container, ['name', 'container_name', 'names', 'short_id', 'id'], '-'))
    return {
      id: String(pickValue(container, ['id', 'short_id', 'name'], index)),
      name: Array.isArray(container.names) ? String(container.names[0] || name) : name,
      image: String(pickValue(container, ['image', 'image_name'], '-')),
      status: statusLabel(status),
      statusTone: statusTone(status),
      ports: formatPorts(container.ports),
    }
  })
}

function resultFailed(tool: ListContainersToolData, record: Record<string, any>) {
  const dockerResult = unwrapDockerResult(record)
  return tool.status === 'failed' || dockerResult.ok === false || Boolean(tool.error || record.error || dockerResult.error)
}

function yesNo(value: unknown) {
  return value === true || value === 'true' || value === 1 || value === '1' ? '是' : '否'
}

/** 将 list_containers 的异步 Docker 协议结果规范化为容器列表卡片模型。 */
export function buildListContainersCardModel(tool: ListContainersToolData): ListContainersCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const failed = resultFailed(tool, record)
  const containers = normalizeContainers(record)
  const id = requestId(record)
  const targetNodeUuid = nodeUuid(args, record)
  const dispatched = !running && !failed && containers.length === 0 && Boolean(id || record.status === 'dispatched')
  const mode: ListContainersMode = running ? 'running' : failed ? 'failed' : dispatched ? 'dispatched' : 'result'
  const rows = containerRows(record)
  const total = Number(pickValue(unwrapDockerResult(record), ['total', 'count'], rows.length || containers.length))
  const runningCount = rows.filter((container) => statusTone(pickValue(container, ['status', 'state'], '')) === 'running').length
  const stoppedCount = rows.filter((container) => statusTone(pickValue(container, ['status', 'state'], '')) === 'stopped').length

  return {
    shell: {
      title: String(tool.title || (mode === 'result' ? '容器列表' : '列出容器')),
      name: String(tool.name || 'list_containers'),
      icon: String(tool.icon || 'mdi-cube-outline'),
      status: running ? 'running' : failed ? 'failed' : 'completed',
      statusLabel: String(tool.statusLabel || (running ? '调用中' : failed ? '执行失败' : dispatched ? '已下发' : '已完成')),
      tone: failed ? 'failed' : 'read',
      riskLevel: running ? '' : 'read',
      duration: String(tool.duration || ''),
      statusTone: !running && !failed ? 'success' : '',
    },
    mode,
    running,
    failed,
    dispatched,
    nodeUuid: targetNodeUuid,
    requestRows: [
      {
        key: 'node',
        icon: 'mdi-server-network',
        label: '节点',
        value: String(pickValue(args, ['node_uuid', 'node'], pickValue(record, ['node_name', 'hostname', 'node'], targetNodeUuid || '-'))),
      },
      {
        key: 'all',
        icon: 'mdi-cube-scan',
        label: '包含已停止容器',
        value: yesNo(pickValue(args, ['all', 'include_stopped', 'show_stopped'], true)),
      },
    ],
    progress: progressValue(tool),
    runningText: '正在请求节点 Docker 容器列表...',
    containers,
    total: Number.isFinite(total) ? total : containers.length,
    runningCount,
    stoppedCount,
    footerText: mode === 'result' ? `共 ${Number.isFinite(total) ? total : containers.length} 个容器` : '',
    actionLabel: mode === 'result' ? '查看全部容器' : dispatched ? '查询节点操作结果' : '',
    errorTitle: '容器列表读取失败',
    reason: String(tool.error || record.error || unwrapDockerResult(record).error || '节点 Docker 管理器暂未返回结果'),
    requestId: id || '-',
    dispatchedText: '节点容器列表请求已下发，请使用 get_node_operation_result 查询结果。',
  }
}
