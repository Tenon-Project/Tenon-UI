import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, isRecord, pickValue } from './toolCardUtils.ts'

type ListFilesToolData = Record<string, any>
type ListFilesMode = 'running' | 'result' | 'dispatched' | 'failed'

interface ListFilesShellModel {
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

export interface ListFileItemModel {
  id: string
  name: string
  type: string
  typeLabel: string
  size: string
  mode: string
  icon: string
  tone: 'directory' | 'file' | 'other'
}

interface ListFilesRequestRowModel {
  key: string
  icon: string
  label: string
  value: string
  monospace?: boolean
}

export interface ListFilesCardModel {
  shell: ListFilesShellModel
  mode: ListFilesMode
  running: boolean
  failed: boolean
  dispatched: boolean
  nodeUuid: string
  path: string
  requestRows: ListFilesRequestRowModel[]
  progress: number
  runningText: string
  entries: ListFileItemModel[]
  total: number
  footerText: string
  actionLabel: string
  errorTitle: string
  reason: string
  requestId: string
  dispatchedText: string
}

function progressValue(tool: ListFilesToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 61))
  if (!Number.isFinite(number)) return 61
  return Math.max(0, Math.min(100, Math.round(number)))
}

function unwrapFileResult(record: Record<string, any>): Record<string, any> {
  const candidates = [
    record?.data,
    record?.result?.data,
    record?.result?.result?.data,
    record?.result?.result,
    record?.result,
    record,
  ]
  const candidate = candidates.find((item) => isRecord(item) && (Array.isArray(item.entries) || isRecord(item.data) || item.ok !== undefined))
  return isRecord(candidate) ? candidate : {}
}

function fileData(record: Record<string, any>): Record<string, any> {
  const unwrapped = unwrapFileResult(record)
  if (isRecord(unwrapped.data)) return unwrapped.data
  return unwrapped
}

function requestId(record: Record<string, any>) {
  return String(
    pickValue(record, ['request_id'], pickValue(record.result || {}, ['request_id'], pickValue(record.result?.result || {}, ['request_id'], ''))),
  )
}

function nodeUuid(args: Record<string, any>, data: Record<string, any>, record: Record<string, any>) {
  return String(pickValue(args, ['node_uuid', 'nodeUuid', 'uuid'], pickValue(data, ['node_uuid', 'nodeUuid', 'uuid'], pickValue(record, ['node_uuid', 'nodeUuid', 'uuid'], ''))))
}

function formatBytes(value: unknown, type: string) {
  if (type === 'dir') return '-'
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return '-'
  if (number >= 1024 * 1024 * 1024) return `${(number / (1024 * 1024 * 1024)).toFixed(1)} GB`
  if (number >= 1024 * 1024) return `${(number / (1024 * 1024)).toFixed(1)} MB`
  if (number >= 1024) return `${(number / 1024).toFixed(1)} KB`
  return `${Math.round(number)} B`
}

function formatMode(value: unknown) {
  const text = String(value || '').trim()
  if (!text) return '-'
  if (text.startsWith('0o')) return text.slice(2).padStart(4, '0')
  return text.padStart(text.length === 3 ? 4 : text.length, '0')
}

function typeLabel(type: string) {
  if (type === 'dir') return '目录'
  if (type === 'file') return '文件'
  if (type === 'other') return '其他'
  return '未知'
}

function typeIcon(type: string) {
  if (type === 'dir') return 'mdi-folder'
  if (type === 'file') return 'mdi-file-document-outline'
  return 'mdi-file-question-outline'
}

function normalizeEntries(record: Record<string, any>): ListFileItemModel[] {
  return asArray(record.entries).slice(0, 4).map((entry, index) => {
    const type = String(pickValue(entry, ['type'], 'unknown'))
    const name = String(pickValue(entry, ['name', 'path'], '-'))
    return {
      id: String(pickValue(entry, ['path', 'name'], index)),
      name,
      type,
      typeLabel: typeLabel(type),
      size: formatBytes(entry.size, type),
      mode: formatMode(entry.mode),
      icon: typeIcon(type),
      tone: type === 'dir' ? 'directory' : type === 'file' ? 'file' : 'other',
    }
  })
}

function resultFailed(tool: ListFilesToolData, record: Record<string, any>) {
  const fileResult = unwrapFileResult(record)
  return tool.status === 'failed' || fileResult.ok === false || Boolean(tool.error || record.error || fileResult.error)
}

/** 将 list_files 的异步文件协议结果规范化为真实文件列表卡片模型。 */
export function buildListFilesCardModel(tool: ListFilesToolData): ListFilesCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const data = fileData(record)
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const failed = resultFailed(tool, record)
  const entries = normalizeEntries(data)
  const id = requestId(record)
  const dispatched = !running && !failed && entries.length === 0 && Boolean(id || record.status === 'dispatched')
  const mode: ListFilesMode = running ? 'running' : failed ? 'failed' : dispatched ? 'dispatched' : 'result'
  const requestedPath = String(pickValue(args, ['path', 'remote_path'], pickValue(data, ['path'], '/')))
  const targetNodeUuid = nodeUuid(args, data, record)
  const total = Number(pickValue(data, ['total', 'count'], asArray(data.entries).length || entries.length))

  return {
    shell: {
      title: String(tool.title || (mode === 'result' ? '文件列表' : '列出文件')),
      name: String(tool.name || 'list_files'),
      icon: String(tool.icon || 'mdi-folder-outline'),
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
    path: requestedPath,
    requestRows: [
      {
        key: 'node',
        icon: 'mdi-server-network',
        label: '节点',
        value: String(pickValue(data, ['node_name', 'hostname', 'node'], pickValue(args, ['node_uuid', 'node'], targetNodeUuid || '-'))),
      },
      {
        key: 'path',
        icon: 'mdi-folder-outline',
        label: '路径',
        value: requestedPath,
        monospace: true,
      },
    ],
    progress: progressValue(tool),
    runningText: '正在请求节点文件列表...',
    entries,
    total: Number.isFinite(total) ? total : entries.length,
    footerText: mode === 'result' ? `共 ${Number.isFinite(total) ? total : entries.length} 项` : '',
    actionLabel: mode === 'result' ? '查看全部文件' : dispatched ? '查询节点操作结果' : '',
    errorTitle: '文件列表读取失败',
    reason: String(tool.error || record.error || unwrapFileResult(record).error || '节点文件管理器暂未返回结果'),
    requestId: id || '-',
    dispatchedText: '节点文件列表请求已下发，请使用 get_node_operation_result 查询结果。',
  }
}
