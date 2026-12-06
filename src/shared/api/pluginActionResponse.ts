import type { PermissionDetail, PluginAgreement, PluginDependency } from '@/types/api'

const PLUGIN_ACTION_CONTINUATIONS = {
  PLUGIN_SANDBOX_CONFIRMATION_REQUIRED: 'sandbox',
  PLUGIN_PERMISSION_APPROVAL_REQUIRED: 'permission',
  PLUGIN_AGREEMENT_REQUIRED: 'agreement',
  PLUGIN_DEPENDENCY_ENABLE_CONFIRMATION_REQUIRED: 'dependency',
} as const

export type PluginActionContinuation =
  typeof PLUGIN_ACTION_CONTINUATIONS[keyof typeof PLUGIN_ACTION_CONTINUATIONS]

/** 插件动作响应信封（同步动作与 Git 后台任务终态共用）。 */
export interface PluginActionResponse {
  status?: number
  code?: string
  message?: string
  data?: {
    task_id?: string
    kind?: string
    status?: string
    plugin_id?: string
    manifest?: { id?: string; name?: string; version?: string; [key: string]: unknown }
    permission_details?: PermissionDetail[]
    permission_approvals?: PermissionDetail[]
    agreements?: PluginAgreement[]
    usage_guide?: Record<string, string> | string | null
    dependencies?: PluginDependency[]
  }
}

export function getPluginActionContinuation(payload: unknown): PluginActionContinuation | null {
  if (!payload || typeof payload !== 'object') return null
  const code = (payload as Record<string, unknown>).code as keyof typeof PLUGIN_ACTION_CONTINUATIONS
  return PLUGIN_ACTION_CONTINUATIONS[code] || null
}

export function isPluginActionContinuationResponse(payload: unknown): boolean {
  return getPluginActionContinuation(payload) !== null
}
