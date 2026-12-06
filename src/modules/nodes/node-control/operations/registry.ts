import type { Component } from 'vue'

export const NODE_OPERATION_GROUPS = Object.freeze([
  'overview',
  'observe',
  'operate',
  'maintain',
] as const)

export type NodeOperationGroup = typeof NODE_OPERATION_GROUPS[number]
export type NodeOperationAvailability = 'always' | 'connected' | 'online'

/**
 * 导航分组标题。
 *
 * 每个分组用独立文案，不复用面板的 labelKey：否则分组标题会与组内某个
 * 面板同名，导航里出现重复文字（例如「系统与软件更新」出现两次）。
 */
export const NODE_OPERATION_GROUP_LABEL_KEYS: Readonly<Record<NodeOperationGroup, string>> = Object.freeze({
  overview: 'node.control.groups.overview',
  observe: 'node.control.groups.observe',
  operate: 'node.control.groups.operate',
  maintain: 'node.control.groups.maintain',
})

export interface NodeOperationSpec {
  readonly id: string
  readonly group: NodeOperationGroup
  readonly labelKey: string
  readonly icon: string
  readonly availability: NodeOperationAvailability
  /** 功能域可见所需的最小权限码集合（满足其一即显示 Tab；留空表示有 node.view 即显示）。 */
  readonly requiredPermissions?: readonly string[]
  /**
   * 面板 SFC 的组件名。
   *
   * 工作区内的所有面板都由 KeepAlive 保留实例：切换面板只做启用/停用切换，
   * 不销毁实例，避免筛选条件、滚动位置、终端回滚缓冲和已拉取列表丢失。
   * 数据新鲜度由各面板 `usePanelRefresh` 在重新启用时按陈旧阈值补拉。
   *
   * KeepAlive 的 `include` 按组件名匹配，名称不一致会静默退化成每次重挂载，
   * 因此每个面板必须通过 `defineOptions({ name })` 声明同名。
   */
  readonly componentName: string
  readonly load: () => Promise<{ default: Component }>
}

const operation = (spec: NodeOperationSpec): NodeOperationSpec => Object.freeze(spec)

export const NODE_OPERATION_SPECS: readonly NodeOperationSpec[] = Object.freeze([
  operation({ id: 'overview', group: 'overview', labelKey: 'node.control.tabs.status', icon: 'mdi-view-dashboard-outline', availability: 'always', requiredPermissions: ['node.view'], componentName: 'OverviewPanel', load: () => import('../panels/OverviewPanel.vue') }),
  operation({ id: 'storage', group: 'overview', labelKey: 'node.control.tabs.storage', icon: 'mdi-harddisk', availability: 'always', requiredPermissions: ['node.storage.read', 'node.view'], componentName: 'StoragePanel', load: () => import('../panels/StoragePanel.vue') }),
  operation({ id: 'performance', group: 'observe', labelKey: 'node.control.tabs.performanceRecords', icon: 'mdi-chart-line', availability: 'connected', requiredPermissions: ['node.telemetry.read', 'node.view'], componentName: 'PerformancePanel', load: () => import('../panels/PerformancePanel.vue') }),
  operation({ id: 'events', group: 'observe', labelKey: 'node.control.tabs.event', icon: 'mdi-bell-outline', availability: 'always', requiredPermissions: ['node.view'], componentName: 'EventPanel', load: () => import('../panels/EventPanel.vue') }),
  operation({ id: 'alarm-rules', group: 'observe', labelKey: 'node.control.tabs.alarmRules', icon: 'mdi-alert-outline', availability: 'always', requiredPermissions: ['node.alarm.read', 'node.alarm.manage'], componentName: 'AlarmRulesPanel', load: () => import('../panels/AlarmRulesPanel.vue') }),
  operation({ id: 'processes', group: 'operate', labelKey: 'node.control.tabs.processList', icon: 'mdi-format-list-bulleted', availability: 'online', requiredPermissions: ['node.process.read', 'node.process.kill'], componentName: 'ProcessPanel', load: () => import('../panels/ProcessPanel.vue') }),
  operation({ id: 'terminal', group: 'operate', labelKey: 'node.control.tabs.terminal', icon: 'mdi-console', availability: 'online', requiredPermissions: ['node.terminal.connect'], componentName: 'TerminalPanel', load: () => import('../panels/TerminalPanel.vue') }),
  operation({ id: 'files', group: 'operate', labelKey: 'node.control.tabs.files', icon: 'mdi-folder-outline', availability: 'online', requiredPermissions: ['node.file.list', 'node.file.read', 'node.file.write'], componentName: 'FilePanel', load: () => import('../panels/FilePanel.vue') }),
  operation({ id: 'remote-desktop', group: 'operate', labelKey: 'node.control.tabs.remoteDesktop', icon: 'mdi-remote-desktop', availability: 'online', requiredPermissions: ['node.remote_desktop'], componentName: 'RemoteDesktopPanel', load: () => import('../panels/RemoteDesktopPanel.vue') }),
  operation({ id: 'containers', group: 'operate', labelKey: 'node.control.tabs.docker', icon: 'mdi-docker', availability: 'online', requiredPermissions: ['node.docker.read', 'node.docker.write'], componentName: 'DockerPanel', load: () => import('../panels/DockerPanel.vue') }),
  operation({ id: 'install', group: 'maintain', labelKey: 'node.control.tabs.install', icon: 'mdi-cloud-download-outline', availability: 'always', requiredPermissions: ['node.edit', 'node.maintenance.execute'], componentName: 'InstallPanel', load: () => import('../panels/InstallPanel.vue') }),
  operation({ id: 'system-maintenance', group: 'maintain', labelKey: 'node.control.tabs.systemMaintenance', icon: 'mdi-update', availability: 'always', requiredPermissions: ['node.maintenance.read', 'node.maintenance.execute', 'node.maintenance.manage'], componentName: 'SystemMaintenancePanel', load: () => import('../panels/SystemMaintenancePanel.vue') }),
  operation({ id: 'system-management', group: 'maintain', labelKey: 'node.control.tabs.systemManagement', icon: 'mdi-security-network', availability: 'always', requiredPermissions: ['node.service.read', 'node.firewall.read', 'node.logs.read', 'node.diagnostics.read', 'node.inventory.read', 'node.patch.read', 'node.vulnerability.read'], componentName: 'SystemManagementPanel', load: () => import('../panels/SystemManagementPanel.vue') }),
  operation({ id: 'access-control', group: 'maintain', labelKey: 'node.control.tabs.accessControl', icon: 'mdi-shield-account-outline', availability: 'always', requiredPermissions: ['node.access.manage'], componentName: 'AccessControlPanel', load: () => import('../panels/AccessControlPanel.vue') }),
  operation({ id: 'system-users', group: 'maintain', labelKey: 'node.control.tabs.systemUsers', icon: 'mdi-account-group-outline', availability: 'online', requiredPermissions: ['node.system_user.view', 'node.system_user.manage'], componentName: 'SystemUsersPanel', load: () => import('../panels/SystemUsersPanel.vue') }),
])

/** 依据当前节点有效权限集合判定功能域 Tab 是否显示（fail-closed：权限未就绪或失败时仅保留 overview）。 */
export const isNodeOperationVisible = (
  spec: NodeOperationSpec,
  effectivePermissions?: readonly string[] | null,
): boolean => {
  if (!spec.requiredPermissions || spec.requiredPermissions.length === 0) {
    return true
  }
  if (!effectivePermissions) {
    return spec.id === 'overview'
  }
  const allowed = new Set(effectivePermissions)
  if (allowed.has('*')) return true
  return spec.requiredPermissions.some((code) => allowed.has(code))
}

/** KeepAlive 的 include 列表：工作区内所有面板都保留实例。 */
export const NODE_WORKSPACE_KEPT_PANEL_NAMES: readonly string[] = Object.freeze(
  NODE_OPERATION_SPECS.map((spec) => spec.componentName),
)

const OPERATION_IDS = new Set(NODE_OPERATION_SPECS.map((spec) => spec.id))

const LEGACY_OPERATION_IDS: Readonly<Record<string, string>> = Object.freeze({
  Status: 'overview',
  Process_list: 'processes',
  Performance_records: 'performance',
  Terminal: 'terminal',
  Files: 'files',
  RemoteDesktop: 'remote-desktop',
  Docker: 'containers',
  Event: 'events',
  Rules: 'alarm-rules',
  Install: 'install',
  SystemMaintenance: 'system-maintenance',
  SystemManagement: 'system-management',
})

type NodeOperationQuery = Record<string, unknown>

const readQueryValue = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return ''
}

const normalizeOperationId = (value: unknown): string => {
  const candidate = readQueryValue(value)
  if (OPERATION_IDS.has(candidate)) return candidate
  return LEGACY_OPERATION_IDS[candidate] || ''
}

export const resolveNodeOperationId = (query: NodeOperationQuery, lastOperationId = ''): string => (
  normalizeOperationId(query.panel) ||
  normalizeOperationId(query.tab) ||
  normalizeOperationId(lastOperationId) ||
  'overview'
)

export const findNodeOperation = (operationId: string): NodeOperationSpec => (
  NODE_OPERATION_SPECS.find((spec) => spec.id === operationId) || NODE_OPERATION_SPECS[0]
)
