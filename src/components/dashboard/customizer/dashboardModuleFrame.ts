import { definitionTitle } from '@/modules/dashboard/metadata'

export type DashboardFrameDensity = 'compact' | 'comfortable' | 'spacious'
export type DashboardFrameContentLayout = 'flush' | 'inline' | 'inset'
export type DashboardFrameResizeDirection = 'sw' | 'se'

export interface DashboardFrameDisplayConfig {
  density?: unknown
  icon?: string
  color?: string
}

export interface DashboardFrameItem {
  id?: string
  moduleType?: string
  displayConfig?: DashboardFrameDisplayConfig
}

export interface DashboardFrameDefinition {
  moduleType?: string
  component?: 'metadata' | 'plugin' | 'custom' | string
  presentation?: {
    title?: string
    icon?: string
    color?: string
    density?: unknown
    category?: string
    contentLayout?: DashboardFrameContentLayout
    iconOverlay?: string
    headerAction?: DashboardFrameHeaderAction
  }
  source?: string
}

export interface DashboardFrameModuleData {
  summary?: Record<string, unknown>
  items?: unknown[]
  unavailable?: boolean
  error?: unknown
}

export interface DashboardFrameTimeRangeOption {
  value: string
  label: string
}

export interface DashboardFrameHeaderAction {
  label?: string
  icon?: string
  iconBefore?: boolean
  iconOnly?: boolean
  refresh?: boolean
  primary?: boolean
  danger?: boolean
  live?: boolean
  actionable?: boolean
  action?: string
}

const FLUSH_CONTENT_MODULES = new Set([
  'builtin.node_overview',
  'builtin.quick_stats',
  'builtin.cluster_task_status',
  'builtin.cluster_task_trend',
  'builtin.cluster_health_overview',
  'builtin.cluster_consistency',
  'builtin.cluster_availability',
  'builtin.audit_log_stream',
  'builtin.arch_distribution',
])

const INLINE_CONTENT_MODULES = new Set([
  'builtin.node_list',
  'builtin.messages',
  'builtin.web_incidents',
  'builtin.web_uptime_rank',
  'builtin.web_endpoint_status',
])

const MODULE_TITLE_OVERRIDES: Record<string, string> = {
  'builtin.node_list': '节点健康列表',
  'builtin.quick_stats': '关注项',
}

const TIME_RANGE_OPTIONS: Record<string, DashboardFrameTimeRangeOption[]> = {
  'builtin.statistics': [
    { value: '15', label: '近 15 分钟' },
    { value: '30', label: '近 30 分钟' },
    { value: '60', label: '近 1 小时' },
  ],
  'builtin.audit_heatmap': [
    { value: '7', label: '近 7 天' },
    { value: '14', label: '近 14 天' },
    { value: '30', label: '近 30 天' },
  ],
}

const DEFAULT_TIME_RANGE: Record<string, string> = {
  'builtin.statistics': '60',
  'builtin.audit_heatmap': '7',
}

export function moduleTypeFor(item: DashboardFrameItem, definition?: DashboardFrameDefinition | null): string {
  return definition?.moduleType || item?.moduleType || ''
}

export function moduleClassFor(moduleType: string): string {
  return String(moduleType || 'unknown').replace(/[^a-zA-Z0-9_-]+/g, '-')
}

export function contentLayoutFor(
  moduleType: string,
  definition?: DashboardFrameDefinition | null,
): DashboardFrameContentLayout {
  const declared = definition?.presentation?.contentLayout
  if (declared === 'flush' || declared === 'inline' || declared === 'inset') return declared
  if (FLUSH_CONTENT_MODULES.has(moduleType)) return 'flush'
  if (INLINE_CONTENT_MODULES.has(moduleType)) return 'inline'
  return 'inset'
}

export function titleFor(moduleType: string, definition: DashboardFrameDefinition | null, item: DashboardFrameItem): string {
  const resolved = MODULE_TITLE_OVERRIDES[moduleType]
    || definitionTitle(definition)
    || item.moduleType
    || '未知模块'
  return resolved === 'Agent审计' ? 'Agent 审计' : resolved
}

export function densityFor(item: DashboardFrameItem, definition?: DashboardFrameDefinition | null): DashboardFrameDensity {
  const value = item?.displayConfig?.density || definition?.presentation?.density || 'comfortable'
  return value === 'compact' || value === 'spacious' ? value : 'comfortable'
}

export function timeRangeOptionsFor(moduleType: string): DashboardFrameTimeRangeOption[] {
  return (TIME_RANGE_OPTIONS[moduleType] || []).map(option => ({ ...option }))
}

export function defaultTimeRangeFor(moduleType: string): string {
  return DEFAULT_TIME_RANGE[moduleType] || ''
}

export function headerActionFor(
  moduleType: string,
  moduleData: DashboardFrameModuleData,
  livePaused: boolean,
  definition?: DashboardFrameDefinition | null,
): DashboardFrameHeaderAction | null {
  const declared = definition?.presentation?.headerAction
  if (declared) return { ...declared }
  const summary = moduleData?.summary || {}
  const items = Array.isArray(moduleData?.items) ? moduleData.items : []
  const actions: Record<string, DashboardFrameHeaderAction> = {
    'builtin.recent_events': { label: `最近 ${Math.max(items.length, 8)} 条` },
    'builtin.recent_tasks': { label: `${summary.total ?? items.length} 个任务` },
    'builtin.node_overview': { label: '刚刚更新', live: true },
    'builtin.node_list': { label: `${summary.total ?? items.length} 个节点` },
    'builtin.cluster_task_status': { label: '今日' },
    'builtin.cluster_task_trend': { label: '近 7 天' },
    'builtin.cluster_health_overview': { label: `${summary.group_count ?? items.length} 个集群` },
    'builtin.cluster_consistency': { label: '重新检查', icon: 'mdi-refresh', iconBefore: true, primary: true, actionable: true, action: 'refresh-data' },
    'builtin.cluster_availability': { label: livePaused ? '已暂停' : '实时', live: !livePaused, actionable: true, action: 'toggle-live' },
    'builtin.audit_log_stream': { label: livePaused ? '已暂停' : '实时', live: !livePaused, actionable: true, action: 'toggle-live' },
    'builtin.messages': { label: '全部已读', primary: true, actionable: true, action: 'mark-messages-read' },
    'builtin.web_incidents': { label: `${summary.total ?? items.length} 个进行中`, danger: true },
    'builtin.web_uptime_rank': { label: '24 小时' },
    'builtin.web_endpoint_status': { label: '最近检查' },
  }
  return actions[moduleType] || null
}
