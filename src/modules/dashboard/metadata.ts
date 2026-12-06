import { formatBrowserDateTime } from '@/shared/time/datetime'

export const THEME_COLORS = [
  { value: 'primary', label: '主色' },
  { value: 'secondary', label: '辅助' },
  { value: 'success', label: '正常' },
  { value: 'warning', label: '警告' },
  { value: 'error', label: '错误' },
  { value: 'info', label: '信息' },
  { value: 'surface', label: '表面' },
  { value: 'surface-variant', label: '弱表面' },
]

export const ICON_OPTIONS = [
  { value: 'mdi-view-dashboard-outline', label: '仪表盘' },
  { value: 'mdi-server-network', label: '节点网络' },
  { value: 'mdi-server-security', label: '节点健康' },
  { value: 'mdi-alert-decagram-outline', label: '关注项' },
  { value: 'mdi-chart-line', label: '趋势图' },
  { value: 'mdi-web-check', label: '站点监控' },
  { value: 'mdi-email-outline', label: '消息中心' },
  { value: 'mdi-bell-alert-outline', label: '事件提醒' },
  { value: 'mdi-grid', label: '热力图' },
  { value: 'mdi-sitemap-outline', label: '集群' },
  { value: 'mdi-memory', label: '架构' },
  { value: 'mdi-format-list-bulleted', label: '列表' },
  { value: 'mdi-table', label: '表格' },
  { value: 'mdi-card-text-outline', label: '卡片' },
]

export const CATEGORY_LABELS = {
  system: '系统',
  node: '节点',
  cluster: '集群',
  operations: '运维',
  monitor: '监控',
  metrics: '指标',
  message: '消息',
  audit: '审计',
  security: '安全',
  plugin: '插件',
}
type CategoryKey = keyof typeof CATEGORY_LABELS
type DashboardDefinition = {
  moduleType?: string
  source?: 'plugin' | string
  presentation?: {
    title?: string
    icon?: string
    color?: string
    category?: CategoryKey | string
  }
}
type DisplayConfig = {
  icon?: string
  color?: string
  fields?: Record<string, FieldDisplayConfig>
}
type FieldDisplayConfig = {
  precision?: number | string
  unit?: string
}
type DataField = {
  key: string
  valueType?: 'text' | 'boolean' | 'number' | 'datetime' | string
  precision?: number | string
  unit?: string
  [key: string]: unknown
}
type DataSource = {
  fields?: DataField[]
  defaultFields?: string[]
}
type ModuleItem = {
  displayConfig?: DisplayConfig
}

export const DENSITY_OPTIONS = [
  { value: 'compact', label: '紧凑' },
  { value: 'comfortable', label: '标准' },
  { value: 'spacious', label: '宽松' },
]

export const FIELD_ALIGN_OPTIONS = [
  { value: 'start', label: '左对齐' },
  { value: 'center', label: '居中' },
  { value: 'end', label: '右对齐' },
]

export const FIELD_WIDTH_OPTIONS = [
  { value: 'auto', label: '自动' },
  { value: 'narrow', label: '窄' },
  { value: 'normal', label: '标准' },
  { value: 'wide', label: '宽' },
]

export function isAllowedColor(color: string) {
  return THEME_COLORS.some(item => item.value === color)
}

export function safeColor(color: unknown, fallback = 'primary') {
  if (typeof color !== 'string') return fallback
  return isAllowedColor(color) ? color : fallback
}

export function colorOptions() {
  return THEME_COLORS.map(item => ({ ...item }))
}

export function iconOptions() {
  return ICON_OPTIONS.map(item => ({ ...item }))
}

export function categoryLabel(category: unknown) {
  if (typeof category === 'string' && category in CATEGORY_LABELS) {
    return CATEGORY_LABELS[category as CategoryKey]
  }
  return '系统'
}

export function moduleSourceLabel(definition?: DashboardDefinition | null) {
  if (!definition) return '不可用'
  if (definition.source === 'plugin') return '插件模块'
  return `${categoryLabel(definition?.presentation?.category)}模块`
}

export function definitionTitle(definition?: DashboardDefinition | null) {
  return definition?.presentation?.title || definition?.moduleType || '未知模块'
}

export function definitionIcon(definition?: DashboardDefinition | null, displayConfig: DisplayConfig = {}) {
  return displayConfig.icon || definition?.presentation?.icon || 'mdi-view-dashboard-outline'
}

export function definitionColor(definition?: DashboardDefinition | null, displayConfig: DisplayConfig = {}) {
  return safeColor(displayConfig.color || definition?.presentation?.color || 'primary')
}

export function sourceFields(dataSource?: DataSource | null, dataConfig: { fields?: string[] } = {}) {
  const fields = Array.isArray(dataSource?.fields) ? dataSource.fields : []
  const selected = Array.isArray(dataConfig?.fields) ? dataConfig.fields : dataSource?.defaultFields || []
  const selectedSet = new Set(selected)
  return fields.map(field => ({
    ...field,
    selected: selectedSet.size === 0 || selectedSet.has(field.key),
  }))
}

export function fieldDisplayConfig(moduleItem: ModuleItem | null | undefined, fieldKey: string): FieldDisplayConfig {
  return moduleItem?.displayConfig?.fields?.[fieldKey] || {}
}

export function formatValue(value: unknown, field: DataField = { key: '' }, fieldConfig: FieldDisplayConfig = {}) {
  if (value === null || value === undefined || value === '') return '-'
  const valueType = field.valueType || 'text'
  if (valueType === 'boolean') return value ? '是' : '否'
  if (valueType === 'number') {
    const precision = Number.isFinite(Number(fieldConfig.precision))
      ? Number(fieldConfig.precision)
      : Number(field.precision || 0)
    const num = Number(value)
    if (!Number.isFinite(num)) return String(value)
    return `${num.toFixed(Math.max(0, Math.min(6, precision)))}${fieldConfig.unit || field.unit || ''}`
  }
  if (valueType === 'datetime') return formatBrowserDateTime(value as string | number | Date) ?? String(value)
  if (Array.isArray(value)) return value.join(' / ')
  if (typeof value === 'object') return Object.values(value as Record<string, unknown>).join(' / ')
  return `${value}${fieldConfig.unit || field.unit || ''}`
}
