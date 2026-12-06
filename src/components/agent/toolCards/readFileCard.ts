import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { isRecord, pickValue } from './toolCardUtils.ts'

type ReadFileToolData = Record<string, any>
type ReadFileMode = 'running' | 'result' | 'dispatched' | 'failed'

interface ReadFileShellModel {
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

interface ReadFileRequestRowModel {
  key: string
  icon: string
  label: string
  value: string
  monospace?: boolean
}

export interface ReadFileCardModel {
  shell: ReadFileShellModel
  mode: ReadFileMode
  running: boolean
  failed: boolean
  dispatched: boolean
  requestRows: ReadFileRequestRowModel[]
  progress: number
  runningText: string
  fileName: string
  fileSize: string
  encoding: string
  binary: boolean
  contentPreview: string
  footerText: string
  actionLabel: string
  errorTitle: string
  reason: string
  requestId: string
  dispatchedText: string
}

function progressValue(tool: ReadFileToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 64))
  if (!Number.isFinite(number)) return 64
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
  const candidate = candidates.find((item) => isRecord(item) && (item.content !== undefined || isRecord(item.data) || item.ok !== undefined))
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

function formatBytes(value: unknown) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return '-'
  if (number >= 1024 * 1024) return `${(number / (1024 * 1024)).toFixed(1)} MB`
  if (number >= 1024) return `${(number / 1024).toFixed(1)} KB`
  return `${Math.round(number)} B`
}

function previewContent(data: Record<string, any>) {
  if (data.binary) return '二进制文件内容已以 base64 返回，建议下载后查看。'
  // 兼容缓存或预览数据中被二次转义的换行，真实节点文件内容仍按原样展示。
  const content = String(data.content || '').replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n')
  if (!content) return '文件内容为空。'
  const lines = content.split(/\r?\n/).slice(0, 8)
  return lines.join('\n')
}

function resultFailed(tool: ReadFileToolData, record: Record<string, any>) {
  const fileResult = unwrapFileResult(record)
  return tool.status === 'failed' || fileResult.ok === false || Boolean(tool.error || record.error || fileResult.error)
}

/** 将 read_file 的异步文件协议结果规范化为文件内容卡片模型。 */
export function buildReadFileCardModel(tool: ReadFileToolData): ReadFileCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const data = fileData(record)
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const failed = resultFailed(tool, record)
  const id = requestId(record)
  const hasContent = data.content !== undefined || data.binary !== undefined
  const dispatched = !running && !failed && !hasContent && Boolean(id || record.status === 'dispatched')
  const mode: ReadFileMode = running ? 'running' : failed ? 'failed' : dispatched ? 'dispatched' : 'result'
  const requestedPath = String(pickValue(args, ['path', 'remote_path'], pickValue(data, ['path'], '-')))

  return {
    shell: {
      title: String(tool.title || (mode === 'result' ? '文件内容' : '读取文件')),
      name: String(tool.name || 'read_file'),
      icon: String(tool.icon || 'mdi-file-document-outline'),
      status: running ? 'running' : failed ? 'failed' : 'completed',
      statusLabel: String(tool.statusLabel || (running ? '调用中' : failed ? '执行失败' : dispatched ? '已下发' : '已读取')),
      tone: failed ? 'failed' : 'read',
      riskLevel: running ? '' : 'read',
      duration: String(tool.duration || ''),
      statusTone: !running && !failed ? 'success' : '',
    },
    mode,
    running,
    failed,
    dispatched,
    requestRows: [
      {
        key: 'node',
        icon: 'mdi-server-network',
        label: '节点',
        value: String(pickValue(data, ['node_name', 'hostname', 'node'], pickValue(args, ['node_uuid', 'node'], '-'))),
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
    runningText: '正在请求文件内容...',
    fileName: String(pickValue(data, ['name', 'file_name'], requestedPath.split('/').filter(Boolean).pop() || '-')),
    fileSize: formatBytes(data.size),
    encoding: String(pickValue(data, ['encoding'], data.binary ? 'base64' : 'utf-8')),
    binary: Boolean(data.binary),
    contentPreview: previewContent(data),
    footerText: mode === 'result' ? '内容预览' : '',
    actionLabel: mode === 'result' ? '复制内容' : dispatched ? '查询节点操作结果' : '',
    errorTitle: '文件读取失败',
    reason: String(tool.error || record.error || unwrapFileResult(record).error || '节点文件管理器暂未返回结果'),
    requestId: id || '-',
    dispatchedText: '文件读取请求已下发，请使用 get_node_operation_result 查询结果。',
  }
}
