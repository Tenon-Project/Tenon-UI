import type { PluginLifecycleDependency } from './plugin'

export interface I18nMessage {
  key: string
  params?: Record<string, string | number>
  fallback?: string
}

export interface ApiResponse<T = unknown> {
  status: boolean | number
  message: I18nMessage | string
  data?: T
  code?: string
}

export interface PaginatedData {
  maxPage: number
  currentPage: number
}

export interface PaginatedResponse<T = unknown> extends ApiResponse {
  data: T & {
    maxPage: number
    currentPage: number
  }
}

export interface WebSocketMessage<T = unknown> {
  action: string
  data: T
}

export interface UsageEntry {
  timestamp: string
  cpu_usage: number
  cpu_cores_usage?: { usage: number }[]
  memory_used: number
  memory_total: number
  disk_io_read_bytes: number
  disk_io_write_bytes: number
  network_usage: NetworkInterface[]
  system_loadavg: SystemLoadavg
  accelerator_usage?: AcceleratorDevice[]
}

export interface NetworkInterface {
  name: string
  bytes_sent: number
  bytes_recv: number
}

export interface SystemLoadavg {
  one_minute: number
  five_minute: number
  fifteen_minute: number
  processor_count: number
}

export interface AcceleratorDevice {
  id?: string
  /** 后端下发的稳定设备标识，用于区分同型号的多张卡。 */
  uuid?: string
  name?: string
  vendor?: string
  type?: string
  index?: number
  usage?: number
  memory?: { usage?: number; total?: number; used?: number }
  temperature?: number
  power?: number
  /** 采集来源，例如 rknpu、nvidia-smi。 */
  source?: string
}

export interface PerformanceRecordData {
  device: string
  start_time: string
  end_time: string
  usage_data: UsageEntry[]
}

/**
 * 通用图表数据序列。
 *
 * 面向图表层的展示语义，不绑定具体图表库：`area` 表示填充面积，`smooth` 表示
 * 平滑曲线，`color` 可写主题变量（`rgb(var(--v-theme-primary))`）由图表层解析。
 */
export interface ChartDataset {
  label: string
  data: (number | null)[]
  /** 序列颜色，支持主题变量写法。 */
  color?: string
  /** 是否填充面积。 */
  area?: boolean
  hidden?: boolean
  pointRadius?: number
  /** 是否平滑曲线。 */
  smooth?: boolean
  /** 线宽。 */
  lineWidth?: number
  /** 是否虚线。 */
  dashed?: boolean
}

export interface PluginInfo {
  id: string
  name: string
  version?: string
  description?: string
  author?: string
  /** 插件分组：内置插件为 manifest 声明的分组键（值域由宿主白名单定义），外置插件固定为 custom */
  group?: string
  status: string
  desired_status?: string
  loaded?: boolean
  icon?: PluginIcon
  sandbox_disabled?: boolean
  error_message?: string
  runtime_error_message?: string
  last_error_message?: string
  /** 侧边栏菜单声明违规信息（分组白名单/跨分组/缺失 i18n key 等），为空表示声明合规 */
  menu_policy_issues?: string[]
  /** 内置插件：随源码交付，不可卸载（后端拒绝删除），但可禁用/启用/清除数据 */
  is_builtin?: boolean
  installed_at?: string
  usage_guide?: Record<string, string> | string
  install_source?: PluginInstallSource
  config_entry?: PluginConfigEntry
  settings?: Array<Record<string, unknown>>
  lifecycle?: PluginLifecycle
}

export interface PluginIcon {
  type: 'mdi' | 'emoji' | 'image' | 'svg' | 'font'
  value?: string
  url?: string
  class?: string
  background?: string
}

export interface PluginInstallSource {
  type: string
  url?: string
  branch?: string
  commit?: string
}

export interface PluginConfigEntry {
  entry?: string
  entry_file?: string
  icon?: string
  title?: string
  /** 标题 i18n 键（如 plugin.<id>.config.title），命中语言包时优先于 title 渲染 */
  title_key?: string
  props?: Record<string, unknown>
}

export interface PluginLifecycle {
  dependencies?: PluginDependency[]
  enabled_dependents?: PluginDependency[]
}

export interface PluginDependency extends PluginLifecycleDependency {
  id: string
  version?: string
  installed_version?: string
  blocking?: boolean
}

export interface PluginAgreement {
  id: string
  title: Record<string, string> | string
  type?: string
  content?: Record<string, string> | string
  summary?: Record<string, string> | string
  url?: string
  version?: string
  required?: boolean
}

export interface PluginComponent {
  plugin_id: string
  component_type: string
  route_path?: string
  entry_file?: string
  menu_title_key?: string
  menu_section?: string
  menu_parent?: string
  menu_parent_title?: string
  menu_parent_title_key?: string
  menu_parent_icon?: string
  menu_parent_order?: number | null
  menu_active_route?: string
}

export interface PluginGitUpdateInfo {
  has_update?: boolean
  error?: boolean
  current_commit?: string
  remote_commit?: string
  remote_version?: string
  requires_permission_approval?: boolean
  permission_details?: PermissionDetail[]
}

export interface PermissionDetail {
  [key: string]: unknown
}

export interface NodeInfo {
  uuid: string
  name: string
  online?: boolean
  ip?: string
  address?: string
  source?: string
  matched_conditions?: Record<string, unknown>[]
}

export interface NodeGroupDetail {
  id?: string | number
  group_id?: string | number
  group_name: string
  group_desc?: string
  group_leader?: { id: number; userName: string }
  node_list?: NodeInfo[]
}

export interface NodeGroupTag {
  id?: string | number
  tag_name?: string
  key?: string
  value?: string
  scope?: string
}

export interface GroupRuleData {
  is_dynamic?: boolean
  kind?: 'static' | 'dynamic'
  expression?: string | Record<string, unknown>
}

export interface DriftProfile {
  uuid: string
  name: string
  interval_minutes?: number
  group?: { id: string | number } | string | number
  group_id?: string | number
  probes?: (string | DriftProbe)[]
}

export interface DriftProbe {
  name?: string
  probe_type?: string
  uuid?: string
}

export interface DriftRun {
  uuid: string
  [key: string]: unknown
}

export interface DriftFinding {
  node?: { name: string } | string
  node_name?: string
  probe?: { name: string } | string
  baseline_value?: string
  baseline?: string
  actual_value?: string
  actual?: string
  severity?: string
}

export interface NormalizedFinding {
  node: string
  probe: string
  baseline: string
  actual: string
  severity: string
}
