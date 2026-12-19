import { PollingClient } from '@/shared/polling'
import axios from "@/shared/api/http";
import type { PluginDashboardLayoutItem, ApprovePermissionsOptions } from "@/types/plugin";

type ApiParams = Record<string, unknown>
type ApiPayload = Record<string, unknown>
type DevtoolsTestTarget = 'all' | 'unit' | 'component' | 'contract' | 'e2e' | 'security' | 'a11y'
export type PluginDeleteCleanupOptions = {
  registered_data?: boolean
  object_storage?: boolean
  local_data?: boolean
}

export const getPluginsApi = () => {
  return axios.get('/api/plugins/')
}

export const getPluginDetailApi = (pluginId: string) => {
  return axios.get(`/api/plugins/${pluginId}`)
}

export const installPluginApi = (pluginId: string, confirmSandboxDisable = false) => {
  return axios.post('/api/plugins/install', {
    plugin_id: pluginId,
    confirm_sandbox_disable: confirmSandboxDisable
  })
}

export const uploadPluginApi = (file: File, confirmSandboxDisable = false) => {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('confirm_sandbox_disable', String(confirmSandboxDisable))
  return axios.post('/api/plugins/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

export const installGitPluginApi = (gitUrl: string, branch: string | null = null, confirmSandboxDisable = false) => {
  return axios.post('/api/plugins/install-git', {
    git_url: gitUrl,
    branch: branch,
    confirm_sandbox_disable: confirmSandboxDisable
  })
}

/**
 * 查询插件 Git 安装/升级/更新检查后台任务。
 *
 * 安装与升级接口只负责提交任务（202 + task_id），git clone 在后台线程执行；
 * 前端按固定间隔轮询该接口，直到任务终态。
 *
 * @param taskId 任务 ID。
 * @returns 任务状态或终态结论（成功数据 / sandbox·权限·协议·依赖等错误码）。
 */
export const getPluginGitTaskApi = (taskId: string) => {
  return axios.get(`/api/plugins/git-tasks/${taskId}`)
}

export const enablePluginApi = async (pluginId: string, confirmSandboxDisable = false, enableDependencies = false) => {
  const url = `/api/plugins/${pluginId}/enable`
  const response = await axios.post(url, {
    confirm_sandbox_disable: confirmSandboxDisable,
    enable_dependencies: enableDependencies
  }, { headers: { Prefer: 'respond-async' } })
  if (!response.data?.pending) return response
  const task = response.data.task_id
  return new Promise<typeof response>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      poller.stop()
      reject(new Error('插件启用任务已超时，请刷新查看状态'))
    }, 3600_000)
    const poller = new PollingClient(async signal => {
      try {
        const result = await axios.get(`${url}/${task}`, { signal })
        if (result.data?.pending) return
        window.clearTimeout(timeout)
        poller.stop()
        resolve(result)
      } catch (error) {
        if (signal.aborted) return
        if ((error as { code?: string }).code === "ERR_NETWORK") throw error
        window.clearTimeout(timeout)
        poller.stop()
        reject(error)
      }
    }, { interval: 1500, maxInterval: 6000, backoffMultiplier: 1.6, enabled: () => !document.hidden })
    poller.start()
  })
}

export const disablePluginApi = (pluginId: string) => {
  return axios.post(`/api/plugins/${pluginId}/disable`)
}

export const reloadPluginApi = (pluginId: string, confirmSandboxDisable = false) => {
  return axios.post(`/api/plugins/${pluginId}/reload`, {
    confirm_sandbox_disable: confirmSandboxDisable
  })
}

export const unloadPluginApi = (pluginId: string) => {
  return axios.post(`/api/plugins/${pluginId}/unload`)
}

export const deletePluginApi = (pluginId: string, cleanupOptions: PluginDeleteCleanupOptions = {}) => {
  return axios.post(`/api/plugins/${pluginId}/delete`, {
    confirm: true,
    plugin_id: pluginId,
    cleanup_options: cleanupOptions
  })
}

/**
 * 内置插件数据清理选项集合。
 *
 * 后端清除契约复用卸载清理的三开关结构（registered_data / object_storage /
 * local_data），但语义为「仅清运行数据」：源码目录与插件身份始终保留。
 */
export type PluginPurgeCleanupOptions = PluginDeleteCleanupOptions

/**
 * 清除内置插件运行数据（源码目录与插件身份保留，插件自动先禁用）。
 *
 * 与 deletePluginApi 同构的确认载荷：confirm 必须为 true 且 plugin_id
 * 与路径一致，否则后端返回 HTTP 409 + confirm_required。
 *
 * @param pluginId 插件 ID。
 * @param cleanupOptions 三个清理开关，至少勾选一项由对话框约束。
 * @returns 信封响应，data 为 { plugin_id, status: 'purging', cleanup_options }。
 */
export const purgePluginDataApi = (pluginId: string, cleanupOptions: PluginPurgeCleanupOptions = {}) => {
  return axios.post(`/api/plugins/${pluginId}/data/purge`, {
    confirm: true,
    plugin_id: pluginId,
    cleanup_options: cleanupOptions
  })
}

/**
 * 查询内置插件数据清理进度。
 *
 * 后台任务存在时返回 data：{ plugin_id, status: 'running'|'succeeded'|'failed',
 * progress, steps_total, steps_done, current_step, summary, error }；
 * 无任务时后端以信封失败应答（axios 会进入 reject 分支）。
 *
 * @param pluginId 插件 ID。
 */
export const getPluginPurgeProgressApi = (pluginId: string) => {
  return axios.get(`/api/plugins/${pluginId}/data/purge/progress`)
}

export const acceptPluginAgreementsApi = (pluginId: string, agreementIds: string[]) => {
  return axios.post(`/api/plugins/${pluginId}/agreements/accept`, {
    agreement_ids: agreementIds
  })
}

export const checkPluginGitUpdateApi = (pluginId: string) => {
  // 触发后台 clone 的检查必须是 POST；GET 只读，不得产生副作用。
  return axios.post(`/api/plugins/${pluginId}/git/update-check`)
}

export const upgradeGitPluginApi = (pluginId: string, confirmSandboxDisable = false, approvedPermissions: string[] | null = null) => {
  const payload: ApiPayload = {
    confirm_sandbox_disable: confirmSandboxDisable
  }
  if (Array.isArray(approvedPermissions)) {
    payload.approved_permissions = approvedPermissions
  }
  return axios.post(`/api/plugins/${pluginId}/git/upgrade`, {
    ...payload
  })
}

export const getUninstallProgressApi = (pluginId: string) => {
  return axios.get(`/api/plugins/${pluginId}/uninstall-progress`)
}

export const getPluginEventsApi = () => {
  return axios.get('/api/plugins/events')
}

export const getPluginComponentsApi = (params: ApiParams = {}) => {
  return axios.get('/api/plugins/components', { params })
}

export const getPluginDashboardModulesApi = () => {
  return axios.get('/api/plugins/dashboard/modules')
}

export const getPluginDashboardLayoutApi = () => {
  return axios.get('/api/plugins/dashboard/layout')
}

export const updatePluginDashboardLayoutApi = (modules: PluginDashboardLayoutItem[]) => {
  return axios.put('/api/plugins/dashboard/layout', { modules })
}

export const getPluginFrontendApi = (pluginId: string) => {
  return axios.get(`/api/plugins/${pluginId}/frontend`)
}

export const getPluginConfigApi = (pluginId: string) => {
  return axios.get(`/api/plugins/${pluginId}/config`)
}

export const updatePluginConfigApi = (pluginId: string, values: Record<string, unknown>) => {
  return axios.put(`/api/plugins/${pluginId}/config`, { values })
}

export const getPluginPermissionsApi = () => {
  return axios.get('/api/plugins/permissions')
}

export const getPermissionRisksApi = () => {
  return axios.get('/api/plugins/permission-risks')
}

export const approvePermissionsApi = (pluginId: string, approvedPermissions: string[], options: ApprovePermissionsOptions = {}) => {
  return axios.post(`/api/plugins/${pluginId}/permissions/approve`, {
    approved_permissions: approvedPermissions,
    ...options
  })
}

export const listPackagesApi = (pluginId: string) => {
  return axios.get(`/api/plugins/${pluginId}/packages`)
}

export const getPluginLogsApi = (pluginId: string, limit = 200, level?: string) => {
  const params: Record<string, string | number> = { limit }
  if (level) {
    params.level = level
  }
  return axios.get(`/api/plugins/${pluginId}/logs`, { params })
}

export const listPluginDumpsApi = (pluginId: string, limit = 50) => {
  return axios.get(`/api/plugins/${pluginId}/dumps`, { params: { limit } })
}

export const getPluginDumpDetailApi = (pluginId: string, dumpId: string) => {
  return axios.get(`/api/plugins/${pluginId}/dumps/${dumpId}`)
}

export const downloadPluginDumpApi = (pluginId: string, dumpId: string) => {
  return axios.get(`/api/plugins/${pluginId}/dumps/${dumpId}`, {
    params: { download: true },
    responseType: 'blob',
  })
}

export const deletePluginDumpApi = (pluginId: string, dumpId: string) => {
  return axios.delete(`/api/plugins/${pluginId}/dumps/${dumpId}`)
}

export const clearPluginDumpsApi = (pluginId: string) => {
  return axios.delete(`/api/plugins/${pluginId}/dumps`)
}

export const getPluginDevtoolsCatalogApi = () => {
  return axios.get('/api/plugins/devtools/catalog')
}

export const validatePluginDevtoolsApi = (pluginId = '', packageRef = '') => {
  return axios.post('/api/plugins/devtools/validate', {
    plugin_id: pluginId,
    package_ref: packageRef,
  })
}

export const testPluginDevtoolsApi = (pluginId = '', target: DevtoolsTestTarget = 'all', packageRef = '') => {
  return axios.post('/api/plugins/devtools/test', {
    plugin_id: pluginId,
    package_ref: packageRef,
    target,
  })
}

export const analyzePluginDevtoolsApi = (pluginId = '', packageRef = '') => {
  return axios.post('/api/plugins/devtools/analyze', {
    plugin_id: pluginId,
    package_ref: packageRef,
  })
}

export const profilePluginDevtoolsApi = (pluginId = '', packageRef = '') => {
  return axios.post('/api/plugins/devtools/profile', {
    plugin_id: pluginId,
    package_ref: packageRef,
  })
}

export const getPluginDevtoolsJobApi = (jobId: string) => {
  return axios.get(`/api/plugins/devtools/jobs/${jobId}`)
}

export const createPluginTraceSessionApi = (pluginId: string, payload: ApiPayload = {}) => {
  return axios.post(`/api/plugins/${pluginId}/devtools/trace-sessions`, payload)
}

export const closePluginTraceSessionApi = (pluginId: string, sessionId: string) => {
  return axios.delete(`/api/plugins/${pluginId}/devtools/trace-sessions/${sessionId}`)
}

export const getPluginTraceEventsApi = (pluginId: string, params: ApiParams = {}) => {
  return axios.get(`/api/plugins/${pluginId}/devtools/traces`, { params })
}

export const getPluginDevtoolsDiagnosticsApi = (pluginId: string) => {
  return axios.get(`/api/plugins/${pluginId}/devtools/diagnostics`)
}

export const getPluginDevtoolsModelRowsApi = (pluginId: string, modelName: string, params: ApiParams = {}) => {
  return axios.get(`/api/plugins/${pluginId}/devtools/models/${encodeURIComponent(modelName)}/rows`, { params })
}

export const getPluginDevtoolsAuditApi = (pluginId: string, params: ApiParams = {}) => {
  return axios.get(`/api/plugins/${pluginId}/devtools/audit`, { params })
}

export const probePluginHookApi = (pluginId: string, payload: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/devtools/hook-probe`, payload)
}

export const probePluginActionApi = (pluginId: string, payload: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/devtools/action-probe`, payload)
}

export const probePluginApiApi = (pluginId: string, payload: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/devtools/api-probe`, payload)
}

export const probePluginStreamApi = (pluginId: string, streamId = '') => {
  return axios.post(`/api/plugins/${pluginId}/devtools/stream-probe`, { stream_id: streamId })
}

export const probePluginStorageApi = (pluginId: string, prefix = '') => {
  return axios.post(`/api/plugins/${pluginId}/devtools/storage-probe`, { prefix })
}

export const getPluginSourceMapApi = (pluginId: string) => {
  return axios.get(`/api/plugins/${pluginId}/devtools/source-map`)
}

export const symbolicatePluginStacktraceApi = (pluginId: string, stack: string, traceId = '') => {
  return axios.post(`/api/plugins/${pluginId}/devtools/stacktrace-symbolicate`, {
    stack,
    trace_id: traceId,
  })
}

export const installPackageApi = (pluginId: string, packageName: string) => {
  return axios.post(`/api/plugins/${pluginId}/packages/install`, {
    package: packageName
  })
}

export const uninstallPackageApi = (pluginId: string, packageName: string) => {
  return axios.post(`/api/plugins/${pluginId}/packages/uninstall`, {
    package: packageName
  })
}

export const pluginGetNodeUsageApi = (pluginId: string, nodeUuid: string) => {
  return axios.get(`/api/plugins/${pluginId}/node/usage`, { params: { node_uuid: nodeUuid } })
}

export const pluginGetNodeEventsApi = (pluginId: string, nodeUuid: string, params: ApiParams = {}) => {
  return axios.get(`/api/plugins/${pluginId}/node/events`, { params: { node_uuid: nodeUuid, ...params } })
}

export const pluginCreateNodeEventApi = (pluginId: string, data: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/node/event/create`, data)
}

export const pluginGetNodeAlarmApi = (pluginId: string, nodeUuid: string) => {
  return axios.get(`/api/plugins/${pluginId}/node/alarm`, { params: { node_uuid: nodeUuid } })
}

export const pluginSetNodeAlarmApi = (pluginId: string, data: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/node/alarm/set`, data)
}

export const pluginGetNodePerformanceApi = (pluginId: string, params: ApiParams) => {
  return axios.get(`/api/plugins/${pluginId}/node/performance`, { params })
}

export const pluginGetNodeProcessesApi = (pluginId: string, nodeUuid: string) => {
  return axios.get(`/api/plugins/${pluginId}/node/processes`, { params: { node_uuid: nodeUuid } })
}

export const pluginKillProcessApi = (pluginId: string, data: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/node/process/kill`, data)
}

export const pluginGetGroupsApi = (pluginId: string, params: ApiParams = {}) => {
  return axios.get(`/api/plugins/${pluginId}/groups`, { params })
}

export const pluginGetGroupDetailApi = (pluginId: string, groupId: string | number) => {
  return axios.get(`/api/plugins/${pluginId}/group/detail`, { params: { group_id: groupId } })
}

export const pluginGetGroupNodesApi = (pluginId: string, groupId: string | number) => {
  return axios.get(`/api/plugins/${pluginId}/group/nodes`, { params: { group_id: groupId } })
}

export const pluginCreateGroupApi = (pluginId: string, data: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/group/create`, data)
}

export const pluginUpdateGroupApi = (pluginId: string, data: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/group/update`, data)
}

export const pluginDeleteGroupApi = (pluginId: string, data: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/group/delete`, data)
}

export const pluginExecuteCommandApi = (pluginId: string, data: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/command/execute`, data)
}

export const pluginGetCommandInfoApi = (pluginId: string, taskUuid: string) => {
  return axios.get(`/api/plugins/${pluginId}/command/info`, { params: { task_uuid: taskUuid } })
}

export const pluginGetCommandResultsApi = (pluginId: string, taskUuid: string) => {
  return axios.get(`/api/plugins/${pluginId}/command/results`, { params: { task_uuid: taskUuid } })
}

export const pluginGetCommandOutputApi = (pluginId: string, taskUuid: string, maxLines = 1000) => {
  return axios.get(`/api/plugins/${pluginId}/command/output`, { params: { task_uuid: taskUuid, max_lines: maxLines } })
}

export const pluginCreateDistributionTaskApi = (pluginId: string, data: ApiPayload) => {
  return axios.post(`/api/plugins/${pluginId}/distribution/create`, data)
}

export const pluginGetDistributionTasksApi = (pluginId: string, params: ApiParams = {}) => {
  return axios.get(`/api/plugins/${pluginId}/distribution/tasks`, { params })
}

export const pluginGetDistributionTaskDetailApi = (pluginId: string, taskUuid: string) => {
  return axios.get(`/api/plugins/${pluginId}/distribution/detail`, { params: { task_uuid: taskUuid } })
}
