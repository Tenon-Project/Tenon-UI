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
   * 节点侧功能开关（safe flag）集合，满足其一即显示 Tab。
   *
   * 与 requiredPermissions（用户权限）正交：权限回答「当前用户能不能看」，
   * 这里回答「节点本身有没有开启该功能」。节点未开启时隐藏 Tab，避免展示
   * 点了也用不起来的空面板（如进程列表在 process_list 关闭时）。
   * 缺省（未声明）表示该面板不受节点开关门控（面板侧能力或已优雅降级）。
   */
  readonly requiredSafeFlags?: readonly string[]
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
  operation({ id: 'diagnostics-logs', group: 'observe', labelKey: 'node.control.tabs.diagnosticsLogs', icon: 'mdi-stethoscope', availability: 'always', requiredPermissions: ['node.logs.read', 'node.diagnostics.read'], componentName: 'DiagnosticsLogsPanel', load: () => import('../panels/DiagnosticsLogsPanel.vue') }),
  operation({ id: 'processes', group: 'operate', labelKey: 'node.control.tabs.processList', icon: 'mdi-format-list-bulleted', availability: 'online', requiredPermissions: ['node.process.read', 'node.process.kill'], requiredSafeFlags: ['process_list'], componentName: 'ProcessPanel', load: () => import('../panels/ProcessPanel.vue') }),
  operation({ id: 'terminal', group: 'operate', labelKey: 'node.control.tabs.terminal', icon: 'mdi-console', availability: 'online', requiredPermissions: ['node.terminal.connect'], requiredSafeFlags: ['connect_terminal'], componentName: 'TerminalPanel', load: () => import('../panels/TerminalPanel.vue') }),
  operation({ id: 'files', group: 'operate', labelKey: 'node.control.tabs.files', icon: 'mdi-folder-outline', availability: 'online', requiredPermissions: ['node.file.list', 'node.file.read', 'node.file.write'], requiredSafeFlags: ['file_manager'], componentName: 'FilePanel', load: () => import('../panels/FilePanel.vue') }),
  operation({ id: 'remote-desktop', group: 'operate', labelKey: 'node.control.tabs.remoteDesktop', icon: 'mdi-remote-desktop', availability: 'online', requiredPermissions: ['node.remote_desktop'], requiredSafeFlags: ['remote_desktop'], componentName: 'RemoteDesktopPanel', load: () => import('../panels/RemoteDesktopPanel.vue') }),
  operation({ id: 'containers', group: 'operate', labelKey: 'node.control.tabs.docker', icon: 'mdi-docker', availability: 'online', requiredPermissions: ['node.docker.read', 'node.docker.write'], requiredSafeFlags: ['docker_manager'], componentName: 'DockerPanel', load: () => import('../panels/DockerPanel.vue') }),
  operation({ id: 'install', group: 'maintain', labelKey: 'node.control.tabs.install', icon: 'mdi-cloud-download-outline', availability: 'always', requiredPermissions: ['node.edit', 'node.maintenance.manage'], componentName: 'InstallPanel', load: () => import('../panels/InstallPanel.vue') }),
  operation({ id: 'system-maintenance', group: 'maintain', labelKey: 'node.control.tabs.systemMaintenance', icon: 'mdi-update', availability: 'always', requiredPermissions: ['node.maintenance.read', 'node.maintenance.execute', 'node.maintenance.manage'], componentName: 'SystemMaintenancePanel', load: () => import('../panels/SystemMaintenancePanel.vue') }),
  operation({ id: 'services', group: 'maintain', labelKey: 'node.control.tabs.services', icon: 'mdi-cog-outline', availability: 'always', requiredPermissions: ['node.service.read'], componentName: 'ServicesPanel', load: () => import('../panels/ServicesPanel.vue') }),
  operation({ id: 'firewall', group: 'maintain', labelKey: 'node.control.tabs.firewall', icon: 'mdi-shield-lock-outline', availability: 'always', requiredPermissions: ['node.firewall.read'], componentName: 'FirewallPanel', load: () => import('../panels/FirewallPanel.vue') }),
  operation({ id: 'assets-security', group: 'maintain', labelKey: 'node.control.tabs.assetsSecurity', icon: 'mdi-shield-search', availability: 'always', requiredPermissions: ['node.inventory.read', 'node.patch.read', 'node.vulnerability.read'], componentName: 'AssetsSecurityPanel', load: () => import('../panels/AssetsSecurityPanel.vue') }),
  operation({ id: 'access-control', group: 'maintain', labelKey: 'node.control.tabs.accessControl', icon: 'mdi-shield-account-outline', availability: 'always', requiredPermissions: ['node.access.manage'], componentName: 'AccessControlPanel', load: () => import('../panels/AccessControlPanel.vue') }),
  operation({ id: 'system-users', group: 'maintain', labelKey: 'node.control.tabs.systemUsers', icon: 'mdi-account-group-outline', availability: 'online', requiredPermissions: ['node.system_user.view', 'node.system_user.manage'], componentName: 'SystemUsersPanel', load: () => import('../panels/SystemUsersPanel.vue') }),
])

/**
 * 依据「用户有效权限」与「节点侧功能开关」判定功能域 Tab 是否显示。
 *
 * 两个维度均 fail-closed：权限未就绪或失败时仅保留 overview；节点开关未
 * 就绪（safe_flags 为空/缺失）时隐藏所有声明了 requiredSafeFlags 的功能域，
 * 避免在拿不到节点能力时展示节点实际用不起来的面板。
 */
export const isNodeOperationVisible = (
  spec: NodeOperationSpec,
  effectivePermissions?: readonly string[] | null,
  nodeSafeFlags?: Readonly<Record<string, unknown>> | null,
): boolean => {
  // 维度一：用户权限（满足其一即显示；未声明表示仅需 node.view）。
  if (spec.requiredPermissions && spec.requiredPermissions.length > 0) {
    if (!effectivePermissions) {
      return spec.id === 'overview'
    }
    const allowed = new Set(effectivePermissions)
    if (!allowed.has('*') && !spec.requiredPermissions.some((code) => allowed.has(code))) {
      return false
    }
  }
  // 维度二：节点侧功能开关（满足其一即显示；未声明表示不受开关门控）。
  if (spec.requiredSafeFlags && spec.requiredSafeFlags.length > 0) {
    if (!nodeSafeFlags) {
      return false
    }
    if (!spec.requiredSafeFlags.some((flag) => nodeSafeFlags[flag] === true)) {
      return false
    }
  }
  return true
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
  SystemManagement: 'services',
  'system-management': 'services',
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

/** 解析 URL 请求的功能域：panel 优先于旧版 tab 参数，两者都未指定时回落到状态页。 */
export const resolveNodeOperationId = (query: NodeOperationQuery): string => (
  normalizeOperationId(query.panel) ||
  normalizeOperationId(query.tab) ||
  'overview'
)

export const findNodeOperation = (operationId: string): NodeOperationSpec => (
  NODE_OPERATION_SPECS.find((spec) => spec.id === operationId) || NODE_OPERATION_SPECS[0]
)
