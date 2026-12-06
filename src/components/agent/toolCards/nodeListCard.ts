import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { asArray, pickValue } from './toolCardUtils.ts'

type NodeListToolData = Record<string, any>

/** 语言包缺失或单测无 i18n 上下文时，按 key 回落中文文案的缺省翻译器。 */
type TranslateFn = (key: string, params?: Record<string, unknown>) => string

interface NodeListShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

export interface NodeListItemModel {
  id: string
  name: string
  cluster: string
  system: string
  online: boolean
  statusLabel: string
}

export interface NodeListFilterModel {
  icon: string
  label: string
  value: string
}

export interface NodeListCardModel {
  shell: NodeListShellModel
  running: boolean
  filters: NodeListFilterModel[]
  progress: number
  runningText: string
  nodes: NodeListItemModel[]
  total: number
  online: number
  offline: number
  footerText: string
  actionLabel: string
}

/** 节点列表卡片 UI 文案（非数据）的中短缺省值。 */
const FALLBACK_TEXTS: Record<string, string> = {
  'agent.nodeListCard.title': '节点列表',
  'agent.nodeListCard.online': '在线',
  'agent.nodeListCard.offline': '离线',
  'agent.nodeListCard.running': '执行中',
  'agent.nodeListCard.failed': '执行失败',
  'agent.nodeListCard.completed': '已完成',
  'agent.nodeListCard.onlyOnlineFilter': '仅在线节点',
  'agent.nodeListCard.yes': '是',
  'agent.nodeListCard.no': '否',
  'agent.nodeListCard.runningQuery': '正在查询节点列表...',
  'agent.nodeListCard.footer': '共 {total} 个节点',
  'agent.nodeListCard.action': '查看全部节点',
}

function applyParams(text: string, params?: Record<string, unknown>): string {
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
    key in params ? String(params[key]) : placeholder,
  )
}

/** 缺省翻译器：key 未注册或未提供文案时回落中文短包（渲染不裸 key）。 */
export function defaultNodeListCardText(key: string, params?: Record<string, unknown>): string {
  const source = FALLBACK_TEXTS[key]
  return typeof source === 'string' ? applyParams(source, params) : key
}

function numberValue(value: unknown, fallback = 0) {
  const number = Number(value ?? fallback)
  return Number.isFinite(number) ? number : fallback
}

function isOnline(node: Record<string, any>) {
  if (typeof node.online === 'boolean') return node.online
  if (typeof node.is_online === 'boolean') return node.is_online
  const status = String(pickValue(node, ['status', 'state'], '')).toLowerCase()
  // 在线状态判定读的是节点数据字段（后端上报值可能是中文），其中文形态
  // 属数据解析而非 UI 文案，不做 i18n。
  if (status.includes('offline') || status.includes('离线')) return false
  if (status.includes('online') || status.includes('正常') || status === 'true' || status === '1') return true
  return true
}

function rawNodes(record: Record<string, any>) {
  return asArray(record.nodes)
}

function clusterLabel(node: Record<string, any>) {
  // 优先取后端给的集群名（`group_names`）；缺失时不再退回裸 group id——
  // 显示数字 id 正是用户反馈要修的问题，无名字时显示「-」更诚实。
  const names = Array.isArray(node.group_names) ? node.group_names : []
  const label = names.map((value) => String(value ?? '')).filter(Boolean).join('、')
  return label || '-'
}

function normalizeNodes(record: Record<string, any>, tx: TranslateFn): NodeListItemModel[] {
  return rawNodes(record).slice(0, 4).map((node, index) => {
    const online = isOnline(node)
    const name = String(pickValue(node, ['name', 'hostname', 'node_name', 'uuid', 'id'], '-'))
    return {
      id: String(node.uuid || node.id || name || index),
      name,
      cluster: clusterLabel(node),
      system: String(pickValue(node, ['os', 'system', 'os_name', 'platform'], '-')),
      online,
      statusLabel: tx(online ? 'agent.nodeListCard.online' : 'agent.nodeListCard.offline'),
    }
  })
}

function yesNo(value: unknown, tx: TranslateFn) {
  return value === true || value === 'true' || value === 1 || value === '1'
    ? tx('agent.nodeListCard.yes')
    : tx('agent.nodeListCard.no')
}

function progressValue(tool: NodeListToolData) {
  const number = Number(pickValue(tool.metadata || {}, ['progress', 'percent'], 62))
  if (!Number.isFinite(number)) return 62
  return Math.max(0, Math.min(100, Math.round(number)))
}

/**
 * 将 list_nodes 工具结果规范化为节点列表卡片模型。
 *
 * UI 文案（标题/状态/页脚/动作等）经 `tx` 翻译；不传时回落中文缺省值，
 * 保证单测与无 i18n 上下文的调用方（预览 harness）行为不变。后端数据
 * （节点名/集群名/系统名）原样透传，不翻译。
 */
export function buildNodeListCardModel(
  tool: NodeListToolData,
  tx: TranslateFn = defaultNodeListCardText,
): NodeListCardModel {
  const record = tool.resultRecord || {}
  const args = tool.args || {}
  const nodes = normalizeNodes(record, tx)
  const allRows = rawNodes(record)
  const total = numberValue(pickValue(record, ['total', 'count', 'total_nodes'], allRows.length || nodes.length))
  const online = numberValue(pickValue(record, ['online', 'online_nodes'], allRows.filter(isOnline).length || nodes.filter((node) => node.online).length))
  const offline = numberValue(pickValue(record, ['offline', 'offline_nodes'], Math.max(total - online, 0)))
  const status = (tool.status || 'completed') as ToolStatus
  const running = status === 'running'
  const statusKey =
    status === 'running'
      ? 'agent.nodeListCard.running'
      : status === 'failed'
        ? 'agent.nodeListCard.failed'
        : 'agent.nodeListCard.completed'

  return {
    shell: {
      title: String(tool.title || tx('agent.nodeListCard.title')),
      name: String(tool.name || 'list_nodes'),
      icon: String(tool.icon || 'mdi-server-network'),
      status,
      statusLabel: String(tool.statusLabel || tx(statusKey)),
      tone: (tool.tone || (status === 'failed' ? 'failed' : 'read')) as ToolTone,
      riskLevel: tool.riskLevel,
      duration: String(tool.duration || ''),
    },
    running,
    // 只保留工具真实支持的过滤项。旧版还有一个「权限范围: 生产集群」的
    // 伪过滤——`list_nodes` 根本没有 `permission_scope` 参数，那是写死的
    // 假数据，会让用户误以为按范围筛过了。
    filters: [
      {
        icon: 'mdi-account-outline',
        label: tx('agent.nodeListCard.onlyOnlineFilter'),
        value: yesNo(pickValue(args, ['only_online', 'online_only', 'online'], false), tx),
      },
    ],
    progress: progressValue(tool),
    runningText: tx('agent.nodeListCard.runningQuery'),
    nodes,
    total,
    online,
    offline,
    footerText: tx('agent.nodeListCard.footer', { total }),
    actionLabel: tx('agent.nodeListCard.action'),
  }
}
