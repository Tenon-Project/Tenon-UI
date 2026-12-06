import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { isRecord, jsonPreview, pickValue } from './toolCardUtils.ts'

type NodeOperationResultToolData = Record<string, any>
type NodeOperationResultMode = 'pending' | 'result' | 'failed'

interface NodeOperationResultShellModel {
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

interface NodeOperationResultRowModel {
  key: string
  icon: string
  label: string
  value: string
  monospace?: boolean
}

interface NodeOperationResultActionModel {
  key: string
  type: string
  label: string
  icon: string
  data: Record<string, unknown>
  tone?: 'primary'
}

export interface NodeOperationResultCardModel {
  shell: NodeOperationResultShellModel
  mode: NodeOperationResultMode
  pending: boolean
  failed: boolean
  rows: NodeOperationResultRowModel[]
  resultTitle: string
  resultText: string
  resultPreview: string
  nodeUuid: string
  requestId: string
  actions: NodeOperationResultActionModel[]
}

function unwrapCachedResult(record: Record<string, any>): Record<string, any> {
  const nested = record.result
  if (isRecord(nested) && isRecord(nested.result)) return nested.result
  return isRecord(nested) ? nested : record
}

function unwrapNodePayload(record: Record<string, any>): Record<string, any> {
  const cached = unwrapCachedResult(record)
  const candidates = [
    cached.data,
    cached.result?.data,
    cached.result,
    cached,
  ]
  const candidate = candidates.find(isRecord)
  return isRecord(candidate) ? candidate : {}
}

function requestId(args: Record<string, any>, record: Record<string, any>) {
  const cached = unwrapCachedResult(record)
  return String(pickValue(args, ['request_id', 'requestId'], pickValue(record, ['request_id'], pickValue(cached, ['request_id'], ''))))
}

function nodeUuid(args: Record<string, any>, record: Record<string, any>) {
  const cached = unwrapCachedResult(record)
  const payload = unwrapNodePayload(record)
  return String(pickValue(args, ['node_uuid', 'nodeUuid', 'uuid'], pickValue(record, ['node_uuid', 'uuid'], pickValue(cached, ['node_uuid', 'uuid'], pickValue(payload, ['node_uuid', 'uuid'], '')))))
}

function modeFor(tool: NodeOperationResultToolData, record: Record<string, any>) {
  const status = String(pickValue(record, ['status', 'state'], tool.status || '')).toLowerCase()
  const payload = unwrapNodePayload(record)
  if (tool.status === 'failed' || payload.ok === false || Boolean(tool.error || record.error || payload.error || payload.reason)) return 'failed'
  if (status === 'pending' || status === 'running' || status === 'queued' || !payload || Object.keys(payload).length === 0) return 'pending'
  return 'result'
}

function resultText(mode: NodeOperationResultMode, record: Record<string, any>) {
  if (mode === 'pending') return '节点尚未返回该异步操作结果，请稍后再次查询。'
  const payload = unwrapNodePayload(record)
  return String(pickValue(payload, ['message', 'summary'], pickValue(record, ['message', 'summary'], '节点异步操作结果已返回。')))
}

function resultPreview(mode: NodeOperationResultMode, record: Record<string, any>) {
  if (mode === 'pending') return ''
  return jsonPreview(unwrapNodePayload(record), 1200)
}

function statusLabel(mode: NodeOperationResultMode) {
  if (mode === 'pending') return '等待回包'
  if (mode === 'failed') return '查询失败'
  return '已返回'
}

function buildActions(mode: NodeOperationResultMode, id: string, node: string, preview: string): NodeOperationResultActionModel[] {
  const actions: NodeOperationResultActionModel[] = []
  if (mode === 'pending' && id) {
    actions.push({
      key: 'query',
      type: 'query-node-result',
      label: '再次查询',
      icon: 'mdi-refresh',
      data: { requestId: id, nodeUuid: node },
      tone: 'primary',
    })
  }
  if (node) {
    actions.push({
      key: 'node',
      type: 'open-node-control',
      label: '打开节点控制',
      icon: 'mdi-open-in-new',
      data: { requestId: id, nodeUuid: node },
    })
  }
  if (preview) {
    actions.push({
      key: 'copy',
      type: 'copy',
      label: '复制结果',
      icon: 'mdi-content-copy',
      data: { text: preview },
    })
  }
  return actions
}

/** 将 get_node_operation_result 查询回包规范化为节点异步结果卡片模型。 */
export function buildNodeOperationResultCardModel(tool: NodeOperationResultToolData): NodeOperationResultCardModel {
  const args = tool.args || {}
  const record = tool.resultRecord || {}
  const mode = modeFor(tool, record)
  const id = requestId(args, record)
  const node = nodeUuid(args, record)
  const preview = resultPreview(mode, record)

  return {
    shell: {
      title: String(tool.title || '节点操作结果'),
      name: String(tool.name || 'get_node_operation_result'),
      icon: String(tool.icon || 'mdi-clipboard-check-outline'),
      status: mode === 'pending' ? 'running' : mode === 'failed' ? 'failed' : 'completed',
      statusLabel: statusLabel(mode),
      tone: mode === 'failed' ? 'failed' : 'read',
      riskLevel: 'read',
      duration: String(tool.duration || ''),
      statusTone: mode === 'result' ? 'success' : '',
    },
    mode,
    pending: mode === 'pending',
    failed: mode === 'failed',
    rows: [
      { key: 'request_id', icon: 'mdi-identifier', label: '请求 ID', value: id || '-', monospace: true },
      { key: 'node', icon: 'mdi-server-network', label: '节点', value: node || '-' },
    ],
    resultTitle: mode === 'pending' ? '结果未返回' : mode === 'failed' ? '查询失败' : '结果已返回',
    resultText: resultText(mode, record),
    resultPreview: preview,
    nodeUuid: node,
    requestId: id,
    actions: buildActions(mode, id, node, preview),
  }
}
