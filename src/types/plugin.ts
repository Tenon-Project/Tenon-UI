/**
 * Shared type definitions for plugin-related data structures.
 */

export interface PluginLifecycleDependency {
  plugin_id?: string
  id?: string
  name?: string
  optional?: boolean
  hard_blocking?: boolean
  auto_enable_available?: boolean
  installed?: boolean
  version_satisfied?: boolean
  enabled?: boolean
  status?: string
  [key: string]: unknown
}

export interface PluginDashboardModule {
  module_id: string
  title?: string
  component?: string
  position?: { x: number; y: number; w: number; h: number }
  [key: string]: unknown
}

export interface PluginDashboardLayoutItem {
  module_id: string
  [key: string]: unknown
}

export interface PluginFrontendPage {
  path: string
  title?: string
  component_type?: string
  [key: string]: unknown
}

export interface PluginConfigField {
  key: string
  value: unknown
  type?: string
  label?: string
  [key: string]: unknown
}

export interface PluginPermission {
  code: string
  name: string
  description?: string
  risk_level?: string
  [key: string]: unknown
}

export interface PluginPermissionRisk {
  code: string
  risk_level: string
  description?: string
  [key: string]: unknown
}

export interface ApprovePermissionsOptions {
  enable?: boolean
  confirm_sandbox_disable?: boolean
  [key: string]: unknown
}

export interface PluginGitUpdateCheck {
  has_update: boolean
  current_version?: string
  latest_version?: string
  [key: string]: unknown
}

export interface UninstallProgress {
  plugin_id: string
  status: string
  progress?: number
  [key: string]: unknown
}

/**
 * 内置插件数据清理进度（purge progress 端点返回的 data 载荷）。
 *
 * status 为 'running' | 'succeeded' | 'failed'；current_step 取值
 * 'registered_data' | 'object_storage' | 'local_data' | 'venv'。
 */
export interface PluginPurgeProgress {
  plugin_id: string
  status: string
  progress?: number
  steps_total?: number
  steps_done?: number
  current_step?: string
  summary?: Record<string, unknown>
  error?: string | null
  [key: string]: unknown
}
