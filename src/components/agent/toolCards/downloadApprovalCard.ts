import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { isRecord, pickValue } from './toolCardUtils.ts'

type DownloadToolData = Record<string, any>
type DownloadMode = 'approval' | 'running' | 'result' | 'failed'

interface DownloadShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
  statusTone?: 'success' | ''
  accentTone?: 'success' | ''
  iconTone?: 'success' | ''
}

interface DownloadRowModel {
  key: string
  icon: string
  label: string
  value: string
  monospace?: boolean
}

export interface DownloadApprovalCardModel {
  shell: DownloadShellModel
  mode: DownloadMode
  approval: boolean
  running: boolean
  failed: boolean
  result: boolean
  rows: DownloadRowModel[]
  metaRows: DownloadRowModel[]
  warningText: string
  runningText: string
  progress: number
  contentPreview: string
  errorText: string
  footerText: string
  actionLabel: string
}

function unwrapResult(record: Record<string, any>) {
  const candidates = [
    record.result?.data,
    record.result?.result?.data,
    record.result?.result,
    record.result,
    record,
  ]
  const candidate = candidates.find((item) => isRecord(item) && (item.content !== undefined || item.binary !== undefined || item.ok !== undefined))
  return isRecord(candidate) ? candidate : {}
}

function fileData(record: Record<string, any>) {
  const unwrapped = unwrapResult(record)
  if (isRecord(unwrapped.data)) return unwrapped.data
  return unwrapped
}

function formatBytes(value: unknown) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return '-'
  if (number >= 1024 * 1024) return `${(number / (1024 * 1024)).toFixed(1)} MB`
  if (number >= 1024) return `${(number / 1024).toFixed(1)} KB`
  return `${Math.round(number)} B`
}

function progressValue(tool: DownloadToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 49))
  if (!Number.isFinite(number)) return 49
  return Math.max(0, Math.min(100, Math.round(number)))
}

function previewContent(data: Record<string, any>) {
  if (data.binary) return '二进制文件内容已返回 base64，可保存后查看。'
  const content = String(data.content || '').replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n')
  if (!content) return '节点已返回文件下载结果。'
  return content.split(/\r?\n/).slice(0, 6).join('\n')
}

function failed(tool: DownloadToolData, record: Record<string, any>) {
  const unwrapped = unwrapResult(record)
  return tool.status === 'failed' || unwrapped.ok === false || Boolean(tool.error || record.error || unwrapped.error)
}

/** 将 download_file 的审批、调用中和文件内容返回结果规范化为下载卡片模型。 */
export function buildDownloadApprovalCardModel(tool: DownloadToolData): DownloadApprovalCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const data = fileData(record)
  const rawStatus = String(tool.status || 'waiting_approval')
  const isFailed = failed(tool, record)
  const isApproval = rawStatus === 'waiting_approval'
  const isRunning = rawStatus === 'running'
  const isResult = !isApproval && !isRunning && !isFailed
  const mode: DownloadMode = isFailed ? 'failed' : isApproval ? 'approval' : isRunning ? 'running' : 'result'
  const remotePath = String(pickValue(args, ['remote_path', 'path'], pickValue(data, ['path'], '-')))

  return {
    shell: {
      title: String(tool.title || (isResult ? '文件下载结果' : '下载文件')),
      name: String(tool.name || 'download_file'),
      icon: String(tool.icon || 'mdi-cloud-download-outline'),
      status: isApproval ? 'waiting_approval' : isRunning ? 'running' : isFailed ? 'failed' : 'completed',
      statusLabel: String(tool.statusLabel || (isApproval ? '等待审批' : isRunning ? '调用中' : isFailed ? '下载失败' : '已返回')),
      tone: isFailed ? 'failed' : isApproval ? 'danger' : 'read',
      riskLevel: isApproval ? 'danger' : '',
      duration: String(tool.duration || ''),
      statusTone: isResult ? 'success' : '',
      accentTone: isResult ? 'success' : '',
      iconTone: isResult ? 'success' : '',
    },
    mode,
    approval: mode === 'approval',
    running: mode === 'running',
    failed: mode === 'failed',
    result: mode === 'result',
    rows: [
      {
        key: 'node',
        icon: 'mdi-server-network',
        label: '节点',
        value: String(pickValue(data, ['node_name', 'hostname', 'node'], pickValue(args, ['node_name', 'node_uuid', 'node'], '-'))),
      },
      {
        key: 'remote_path',
        icon: 'mdi-folder-outline',
        label: '远程路径',
        value: remotePath,
        monospace: true,
      },
    ],
    metaRows: [
      {
        key: 'file',
        icon: 'mdi-file-download-outline',
        label: '文件',
        value: String(pickValue(data, ['name', 'file_name'], remotePath.split('/').filter(Boolean).pop() || '-')),
      },
      {
        key: 'size',
        icon: 'mdi-database-arrow-down-outline',
        label: '大小',
        value: formatBytes(data.size),
      },
      {
        key: 'encoding',
        icon: 'mdi-code-json',
        label: '编码',
        value: String(pickValue(data, ['encoding'], data.binary ? 'base64' : 'utf-8')),
      },
    ],
    warningText: '请确认路径不包含密钥、凭据或业务敏感数据。',
    runningText: '正在请求节点文件下载...',
    progress: progressValue(tool),
    contentPreview: previewContent(data),
    errorText: String(tool.error || record.error || unwrapResult(record).error || '节点文件下载失败'),
    footerText: isApproval ? '请在确认弹窗中处理审批' : isResult ? '内容预览' : '',
    actionLabel: isResult ? '复制内容' : '',
  }
}
