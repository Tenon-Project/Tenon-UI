import axios from "@/shared/api/http";
import {downloadNodeConfigPack} from "@/scripts/node/nodeConfig";
import type {NodeSafeConfig} from "@/scripts/node/nodeConfig";
import {apiNodesPath} from "@/shared/api/paths";
import message from "@/scripts/utils/message";
import { showRequestError } from "@/scripts/utils/apiError";
import type { NodeAuthRestrictions, NodeImportData } from "@/types/node";
import type { NodeWsTicketRequest } from "@/types/auth";

type ApiPayload = Record<string, unknown>
type Callback = (...args: string[]) => void

async function del_node(_el: unknown, node_uuid: string, callback: Callback, code = "") {
  return deleteNodeApi(node_uuid, code).then(() => callback()).catch((err: unknown) => showRequestError(message, null, err))
}

function reset_token(_el: unknown, node_uuid: string, callback: Callback, code = "") {
  return resetNodeTokenApi(node_uuid, code).then(res => {
    const data = res.data
    if (data) return callback(data.token)
  }).catch((err: unknown) => showRequestError(message, null, err))
}

function add_node(name: string, description: string, tags: string[], group: unknown, auth_restrictions: NodeAuthRestrictions) {
  return axios.post(apiNodesPath('/'), {
    node_name: name,
    node_description: description,
    node_tags: tags,
    node_group: group,
    node_auth_restrictions: auth_restrictions
  })
}

function edit_node(node_uuid: string, name: string, description: string, tags: string[], group: unknown, auth_restrictions: NodeAuthRestrictions) {
  return axios.put(apiNodesPath(node_uuid), {
    node_name: name,
    node_description: description,
    node_tags: tags,
    node_group: group,
    node_auth_restrictions: auth_restrictions
  })
}

function get_node_info(node_uuid: string) {
  return axios.get(apiNodesPath(node_uuid))
}

function get_base_node_list(search = "", pageIndex = 1, pageSize = 20, config: Record<string, unknown> = {}) {
  return axios.get(apiNodesPath('/base-list'), {
    ...config,
    params: {
      page: pageIndex,
      pageSize,
      search: search
    }
  })
}

function getNodeListApi(params: Record<string, unknown>, signal?: AbortSignal) {
  return axios.get(apiNodesPath('/'), {params, signal})
}

function getNodeEventListApi(data: Record<string, unknown> & { node_uuid: string }) {
  const { node_uuid, level, dateRange, ...params } = data
  return axios.get(apiNodesPath(`/${node_uuid}/events`), {params: {
    ...params,
    level: Array.isArray(level) ? JSON.stringify(level) : level,
    dateRange: dateRange && typeof dateRange === 'object' ? JSON.stringify(dateRange) : dateRange,
  }})
}

function save_import_node_list(node_list: NodeImportData[], code = "") {
  return axios.post(apiNodesPath('/import/save'), {
    node_list: node_list,
    code,
  })
}

export interface NodeImportStructuredItem {
  node_name: string
  description?: string
  node_tags?: string[]
  node_group?: number | null
  node_auth_restrictions?: NodeAuthRestrictions
}

export interface NodeImportSaveStructuredPayload {
  nodes: NodeImportStructuredItem[]
  safe_config?: Record<string, boolean | string>
  code: string
}

export const saveImportNodesApi = (payload: NodeImportSaveStructuredPayload) => {
  return axios.post(apiNodesPath('/import/save'), payload)
}

export const validateNodeNamesApi = (names: string[]) => {
  return axios.post(apiNodesPath('/validate-names'), { names })
}

function consume_import_node_config_ticket(config_ticket: string) {
  return axios.post(apiNodesPath('/import/config'), {
    config_ticket,
  })
}

function generate_node_config_pack(
  server_host: string,
  node_data_list: Record<string, unknown>[],
  safe_config?: Partial<NodeSafeConfig>,
  options: Record<string, unknown> = {}
) {
  return downloadNodeConfigPack(server_host, node_data_list, safe_config, options)
}

export const getNodeDisksApi = (nodeUuid: string) => {
  return axios.get(apiNodesPath(`/${nodeUuid}/disks`))
}

export const getNodeAlarmApi = (nodeUuid: string) => {
  return axios.get(apiNodesPath(`/${nodeUuid}/alarm`))
}

export const updateNodeAlarmApi = (nodeUuid: string, data: ApiPayload) => {
  return axios.put(apiNodesPath(`/${nodeUuid}/alarm`), data)
}

export const createRemoteDesktopSessionApi = (nodeUuid: string, data: ApiPayload) => {
  return axios.post(apiNodesPath(`/${nodeUuid}/remote-desktop/sessions`), data)
}

export const createRemoteDesktopConnectTicketApi = (nodeUuid: string, sessionId: string, data: ApiPayload) => {
  return axios.post(apiNodesPath(`/${nodeUuid}/remote-desktop/sessions/${sessionId}/connect`), data)
}

export const closeRemoteDesktopSessionApi = (nodeUuid: string, sessionId: string) => {
  return axios.post(apiNodesPath(`/${nodeUuid}/remote-desktop/sessions/${sessionId}/close`))
}

export const getNodeEventDetailApi = (eventId: string | number) => {
  return axios.get(apiNodesPath(`/events/${eventId}`))
}

export interface NodeDeleteConflict {
  kind: string
  count: number
  label: string
}

export interface NodeDeletePreflight {
  node_uuid: string
  node_name: string
  online: boolean
  delete_state: 'none' | 'uninstalling' | 'uninstall_failed'
  delete_task_id: string
  saved_credential: {
    exists?: boolean
    host?: string
    port?: number
    username?: string
    auth_method?: number
    host_key_sha256?: string
    updated_at?: string | null
  }
  conflicts: NodeDeleteConflict[]
  has_conflicts: boolean
}

export interface NodeDeleteOptions {
  code?: string
  uninstall_agent?: boolean
  force?: boolean
  use_saved_credential?: boolean
  allow_unknown_host?: boolean
  auto_elevate_root?: boolean
  ssh?: {
    host: string
    port?: number
    username?: string
    auth_method: 'password' | 'private_key'
    password?: string
    private_key?: string
    passphrase?: string
  }
}

export interface NodeBatchDeletePayload {
  node_uuids: string[]
  code: string
  uninstall_agent?: boolean
  force?: boolean
}

export const getNodeDeletePreflightApi = (nodeUuid: string) => {
  return axios.get(apiNodesPath(`/${encodeURIComponent(nodeUuid)}/delete-preflight`))
}

export const deleteNodeApi = (nodeUuid: string, codeOrOptions: string | NodeDeleteOptions = "") => {
  const options: NodeDeleteOptions = typeof codeOrOptions === "string" ? { code: codeOrOptions } : codeOrOptions
  return axios.delete(apiNodesPath(nodeUuid), {
    data: options,
    params: options.code ? { code: options.code } : undefined,
  })
}

export const batchDeleteNodesApi = (payload: NodeBatchDeletePayload) => {
  return axios.post(apiNodesPath('/batch-delete'), payload)
}

export const resetNodeTokenApi = (nodeUuid: string, code = "") => {
  return axios.post(apiNodesPath(`/${nodeUuid}/reset-token`), {code})
}

export const getNodeSystemOperationSummaryApi = (nodeUuid: string) => {
  return axios.get(apiNodesPath(`/${nodeUuid}/system-operations/summary`))
}

export const submitNodeSystemOperationApi = (
  nodeUuid: string,
  data: { operation: 'reboot' | 'shutdown'; idempotency_key: string; reason?: string },
) => axios.post(apiNodesPath(`/${nodeUuid}/system-operations`), data)

export interface NodeAgentUpgradeOperation { operation_id: string; node_uuid?: string; request_id: string; target_version: string; status: string; error_code: string; error_message: string; result: Record<string, unknown>; created_at?: string; sent_at?: string | null; started_at?: string | null; completed_at?: string | null }
export interface AgentReleaseSummary { version: string; platforms?: string[]; [key: string]: unknown }
export interface AgentReleasesResponse { latest_version: string; releases: AgentReleaseSummary[] }
export interface SmartAgentUpgradePayload { target_version?: string; channel?: 'auto' | 'grpc' | 'ssh'; idempotency_key: string; code?: string }
export interface BatchAgentUpgradePayload { node_uuids: string[]; target_version?: string; channel?: 'auto' | 'grpc' | 'ssh'; idempotency_key?: string; code?: string }
export const listAgentReleasesApi = () => axios.get(apiNodesPath('/agent-releases'))
export const smartUpgradeNodeAgentApi = (nodeUuid: string, data: SmartAgentUpgradePayload) => axios.post(apiNodesPath(`/${encodeURIComponent(nodeUuid)}/agent/upgrade`), data)
export const triggerNodeAgentUpgradeApi = smartUpgradeNodeAgentApi
export const batchUpgradeNodeAgentsApi = (data: BatchAgentUpgradePayload) => axios.post(apiNodesPath('/agent/batch-upgrade'), data)
export const listNodeAgentUpgradeOperationsApi = (nodeUuid: string) => axios.get(apiNodesPath(`/${nodeUuid}/system-maintenance/agent-upgrades`))
export const createNodeAgentUpgradeOperationApi = (nodeUuid: string, data: { target_version?: string; source_url: string; source_sha256: string; requirements_url: string; requirements_sha256: string; wheelhouse_url?: string; wheelhouse_sha256?: string; idempotency_key: string }) => axios.post(apiNodesPath(`/${nodeUuid}/system-maintenance/agent-upgrades`), data)

export type NodeMaintenanceOperation =
  | 'check_system_updates' | 'check_package_updates' | 'refresh_package_metadata' | 'install_system_updates' | 'list_installed_packages'
  | 'search_packages' | 'get_package_info' | 'install_packages' | 'remove_packages'
  | 'upgrade_packages' | 'upgrade_all_packages' | 'clean_package_cache'
  | 'autoremove_packages' | 'repair_package_manager' | 'release_upgrade' | 'get_reboot_required'

export interface NodeMaintenanceRequest {
  operation: NodeMaintenanceOperation
  packages?: string[]
  update_ids?: string[]
  query?: string
  package_kind?: 'formula' | 'cask'
  idempotency_key: string
}

export const getNodeSystemMaintenanceProfileApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-maintenance/profile`))
export const preflightNodeSystemMaintenanceApi = (nodeUuid: string, data: NodeMaintenanceRequest) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-maintenance/preflight`), data)
export const listNodeSystemMaintenanceOperationsApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-maintenance/operations`))
export const getNodeSystemMaintenanceOperationApi = (nodeUuid: string, operationId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-maintenance/operations/${operationId}`))
export const createNodeSystemMaintenanceOperationApi = (nodeUuid: string, data: NodeMaintenanceRequest) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-maintenance/operations`), data)
export const confirmNodeSystemMaintenanceOperationApi = (nodeUuid: string, operationId: string, confirmationToken: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-maintenance/operations/${operationId}/confirm`), { confirmation_token: confirmationToken })
export const cancelNodeSystemMaintenanceOperationApi = (nodeUuid: string, operationId: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-maintenance/operations/${operationId}/cancel`), {})

export interface NodeMaintenanceModeRequest {
  reason: string
  idempotency_key: string
  duration_minutes: number
  task_strategy?: 'block_only' | 'wait' | 'drain' | 'pause'
}

export interface NodeMaintenanceModeExtendRequest {
  duration_minutes: number
}

export const getNodeMaintenanceModeApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/maintenance-mode`))
export const enterNodeMaintenanceModeApi = (nodeUuid: string, data: NodeMaintenanceModeRequest) =>
  axios.post(apiNodesPath(`/${nodeUuid}/maintenance-mode`), data)
export const exitNodeMaintenanceModeApi = (nodeUuid: string, windowId: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/maintenance-mode/${windowId}/exit`), {})
export const extendNodeMaintenanceModeApi = (nodeUuid: string, windowId: string, data: NodeMaintenanceModeExtendRequest) =>
  axios.post(apiNodesPath(`/${nodeUuid}/maintenance-mode/${windowId}/extend`), data)

export interface MaintenanceProtectionRule {
  rule_id: number
  scope: 'global' | 'node'
  node_uuid: string
  resource_type: 'image' | 'container' | 'network' | 'volume' | 'build_cache' | 'package_cache'
  selector: { labels?: Record<string, string>; resource_ids?: string[] }
  enabled: boolean
  created_at: string
}

export type MaintenanceProtectionRuleWrite = Pick<MaintenanceProtectionRule, 'scope' | 'resource_type' | 'selector' | 'enabled'>
export const listMaintenanceProtectionRulesApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/maintenance-protection-rules`))
export const createMaintenanceProtectionRuleApi = (nodeUuid: string, payload: MaintenanceProtectionRuleWrite) =>
  axios.post(apiNodesPath(`/${nodeUuid}/maintenance-protection-rules`), payload)
export const updateMaintenanceProtectionRuleApi = (nodeUuid: string, ruleId: number, payload: MaintenanceProtectionRuleWrite) =>
  axios.put(apiNodesPath(`/${nodeUuid}/maintenance-protection-rules/${ruleId}`), payload)
export const deleteMaintenanceProtectionRuleApi = (nodeUuid: string, ruleId: number) =>
  axios.delete(apiNodesPath(`/${nodeUuid}/maintenance-protection-rules/${ruleId}`))

export interface NodeNetworkDiagnosticRequest {
  kind: 'dns' | 'tcp' | 'tls' | 'http' | 'https' | 'route' | 'mtu' | 'ntp' | 'time'
  target?: string
  port?: number
  timeout_seconds?: number
  idempotency_key: string
}

export interface NodeNetworkDiagnosticRun {
  run_id: string
  request_id: string
  node_uuid: string
  kind: 'dns' | 'tcp' | 'tls' | 'http' | 'https' | 'route' | 'mtu' | 'ntp' | 'time'
  target: string
  port: number
  timeout_seconds: number
  status: 'pending' | 'sent' | 'succeeded' | 'failed'
  result: Record<string, unknown>
  error_code: string
  error_message: string
  created_at: string
  sent_at: string | null
  completed_at: string | null
}

export const listNodeNetworkDiagnosticsApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/network-diagnostics`))
export const createNodeNetworkDiagnosticApi = (nodeUuid: string, data: NodeNetworkDiagnosticRequest) =>
  axios.post(apiNodesPath(`/${nodeUuid}/network-diagnostics`), data)
export const getNodeNetworkDiagnosticApi = (nodeUuid: string, runId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/network-diagnostics/${runId}`))

export type NodeDiagnosticTemplate = 'offline' | 'disk' | 'network' | 'time' | 'docker' | 'gpu' | 'update' | 'service' | 'agent'
export interface NodeDiagnosticJob {
  job_id: string
  node_uuid: string
  template: NodeDiagnosticTemplate
  status: 'pending' | 'collecting' | 'uploading' | 'verifying' | 'succeeded' | 'failed' | 'expired'
  error_code: string
  error_message: string
  expires_at: string
  created_at?: string
  artifact_id: string
  size_bytes: number
}
export const listNodeDiagnosticJobsApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/diagnostics`))
export const createNodeDiagnosticJobApi = (nodeUuid: string, data: { template: NodeDiagnosticTemplate; idempotency_key: string }) =>
  axios.post(apiNodesPath(`/${nodeUuid}/diagnostics`), data)
export const getNodeDiagnosticJobApi = (nodeUuid: string, jobId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/diagnostics/${jobId}`))
export const getNodeDiagnosticDownloadApi = (nodeUuid: string, jobId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/diagnostics/${jobId}/download`))

export type NodeSystemLogSource = 'system' | 'kernel' | 'agent' | 'service'
export interface NodeSystemLogQuery {
  export_id: string
  status: string
  source: NodeSystemLogSource
  service_id: string
  contains: string
  severity: '' | 'debug' | 'info' | 'warning' | 'error' | 'critical'
  since_minutes: number
  limit: number
  result: { entries?: string[]; truncated?: boolean }
  error_message: string
}
export const createNodeSystemLogQueryApi = (nodeUuid: string, data: { source: NodeSystemLogSource; since_minutes: number; limit: number; service_id?: string; contains?: string; severity?: '' | 'debug' | 'info' | 'warning' | 'error' | 'critical'; idempotency_key: string }) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-logs/queries`), data)
export const getNodeSystemLogQueryApi = (nodeUuid: string, exportId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-logs/queries/${exportId}`))
export const downloadNodeSystemLogApi = (nodeUuid: string, exportId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-logs/queries/${exportId}/download`), { responseType: 'blob' })

export interface NodeSystemLogFollow {
  follow_id: string
  node_uuid: string
  status: 'requested' | 'running' | 'stopping' | 'stopped' | 'completed' | 'failed' | 'expired'
  source: NodeSystemLogSource
  service_id: string
  contains: string
  max_seconds: number
  entry_count: number
  output_bytes: number
  last_sequence: number
  error_code: string
  error_message: string
  sse_path?: string
  sse_purpose?: string
}
export const createNodeSystemLogFollowApi = (nodeUuid: string, data: { source: NodeSystemLogSource; service_id?: string; contains?: string; max_seconds: number; idempotency_key: string }) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-logs/follows`), data)
export const getNodeSystemLogFollowApi = (nodeUuid: string, followId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-logs/follows/${followId}`))
export const stopNodeSystemLogFollowApi = (nodeUuid: string, followId: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-logs/follows/${followId}/stop`), {})

export interface NodeInventoryChange {
  field: string
  before: { value?: unknown }
  after: { value?: unknown }
  severity: 'info' | 'warning'
  maintenance_context?: { maintenance_window_id?: string; maintenance_status?: string; cluster_run_id?: string }
}

export interface NodeInventorySnapshot {
  snapshot_id?: string
  status?: 'none'
  inventory?: Record<string, unknown>
  collected_at?: string
  changes?: NodeInventoryChange[]
}

export const collectNodeInventoryApi = (nodeUuid: string, idempotencyKey: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/inventory`), { idempotency_key: idempotencyKey })
export const getNodeInventoryApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/inventory`))
export interface NodeInventoryHistoryItem { snapshot_id: string; content_sha256: string; collected_at: string; is_current: boolean; change_count: number; maintenance_related_changes: number }
export const listNodeInventoryHistoryApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/inventory/history`))
export const getNodeInventoryHistorySnapshotApi = (nodeUuid: string, snapshotId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/inventory/history/${snapshotId}`))

/** GPU 健康等级，由后端派生，前端只做展示映射。 */
export type GpuHealthLevel = 'ok' | 'warning' | 'critical' | 'unknown'

/** GPU 健康原因码，前端按码查 i18n，不在后端拼句子。 */
export type GpuHealthReason =
  | 'ecc_uncorrected'
  | 'ecc_corrected_increased'
  | 'retired_pages_pending'
  | 'remapped_rows_failure'
  | 'nvlink_link_down'
  | 'throttle_active'
  | 'temperature_high'
  | 'power_near_limit'

export interface GpuEccCounters {
  corrected_volatile?: number
  uncorrected_volatile?: number
  corrected_aggregate?: number
  uncorrected_aggregate?: number
}

export interface GpuNvlinkLink {
  link_id: number
  state: 'active' | 'inactive'
  speed_gbps?: number
  remote_gpu_index?: number
}

export interface GpuNvlinkState {
  supported: boolean
  links: GpuNvlinkLink[]
}

export interface GpuDeviceHealth {
  gpu_index?: number
  gpu_uuid?: string
  name?: string
  pci_bus_id?: string
  driver_version?: string
  ecc_mode?: 'enabled' | 'disabled' | 'unsupported'
  ecc?: GpuEccCounters
  retired_pages_pending?: boolean
  remapped_rows_pending?: boolean
  remapped_rows_failure?: number
  temperature_c?: number
  power_w?: number
  power_limit_w?: number
  clock_sm_mhz?: number
  clock_mem_mhz?: number
  clock_max_sm_mhz?: number
  clock_max_mem_mhz?: number
  pstate?: string
  fan_percent?: number
  utilization_percent?: number
  memory_total_mib?: number
  memory_used_mib?: number
  throttle_reasons?: string[]
  nvlink?: GpuNvlinkState
}

export interface GpuHealthDevice extends GpuDeviceHealth {
  health: { level: GpuHealthLevel; reasons: GpuHealthReason[] }
  ecc_delta: { corrected: number; uncorrected: number; comparable: boolean }
}

export interface GpuTopologyLink {
  source: number
  target: number
  kind: string
  link_count?: number
}

export interface GpuTopologyNicLink {
  gpu: number
  nic: string
  kind: string
}

export interface GpuTopology {
  labels: string[]
  matrix: string[][]
  links: GpuTopologyLink[]
  nic_links: GpuTopologyNicLink[]
}

export interface NodeGpuHealthSnapshot {
  status?: 'none'
  snapshot_id?: string
  collected_at?: string
  supported?: boolean
  source?: string
  driver_version?: string
  devices?: GpuHealthDevice[]
  topology?: GpuTopology | null
}

export interface NodeGpuHealthHistoryItem {
  snapshot_id: string
  collected_at: string
  is_current: boolean
  supported: boolean
  device_count: number
}

export const collectNodeGpuHealthApi = (nodeUuid: string, idempotencyKey: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/gpu-health`), { idempotency_key: idempotencyKey })
export const getNodeGpuHealthApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/gpu-health`))
export const listNodeGpuHealthHistoryApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/gpu-health/history`))

export interface NodePackageEntry {
  name: string
  version: string
  source: string
}

export interface NodePackageInventorySnapshot {
  snapshot_id?: string
  status?: 'none'
  platform?: string
  package_manager?: string
  agent_version?: string
  content_sha256?: string
  packages?: NodePackageEntry[]
  reboot_required?: boolean
  collected_at?: string
  is_current?: boolean
  change_count?: number
  changes_truncated?: boolean
  changes?: NodePackageChange[]
}

export interface NodePackageChange {
  kind: 'added' | 'removed' | 'version_changed'
  package_name: string
  source: string
  before_version: string
  after_version: string
  maintenance_context?: { maintenance_window_id?: string; maintenance_status?: string; cluster_run_id?: string }
}

export interface NodePackageInventoryHistoryItem {
  snapshot_id: string
  content_sha256: string
  collected_at: string
  is_current: boolean
  package_count: number
  change_count: number
  maintenance_related_changes: number
  truncated: boolean
}

export const collectNodePackageInventoryApi = (nodeUuid: string, idempotencyKey: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/inventory/packages`), { idempotency_key: idempotencyKey })
export const getNodePackageInventoryApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/inventory/packages`))
export const listNodePackageInventoryHistoryApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/inventory/packages/history`))
export const getNodePackageInventoryHistorySnapshotApi = (nodeUuid: string, snapshotId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/inventory/packages/history/${snapshotId}`))

export type NodeSbomFormat = 'spdx-json' | 'cyclonedx-json'
export interface NodeSbomArtifact {
  artifact_id: string
  node_uuid: string
  package_snapshot_id: string
  format: NodeSbomFormat
  content_sha256: string
  document?: Record<string, unknown>
  created_at: string
}
export const createNodeSbomArtifactApi = (nodeUuid: string, format: NodeSbomFormat) =>
  axios.post(apiNodesPath(`/${nodeUuid}/inventory/sbom`), { format })
export const listNodeSbomArtifactsApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/inventory/sbom`))
export const downloadNodeSbomArtifactApi = (nodeUuid: string, artifactId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/inventory/sbom/${artifactId}/download`), { responseType: 'blob' })

export type NodeMaintenancePreviewKind = 'docker' | 'package-cache'
export interface NodeMaintenancePreviewItem {
  resource_type: string
  resource_id: string
  size_bytes: number
  reclaimable_bytes: number
  protected?: boolean
  protection_reason?: string
  selectable: boolean
}
export interface NodeMaintenancePreview {
  preview_id: string
  node_uuid: string
  kind: NodeMaintenancePreviewKind
  status: string
  snapshot: { estimated_reclaimable_bytes?: number }
  snapshot_sha256: string
  expires_at: string
  error_message: string
  approval_request_id: string
  selected_resource_ids: string[]
  execution_result: Record<string, unknown>
  executed_at: string | null
  items: NodeMaintenancePreviewItem[]
}
export const createDockerMaintenancePreviewApi = (nodeUuid: string, idempotencyKey: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/maintenance-previews/docker`), { idempotency_key: idempotencyKey })
export const getDockerMaintenancePreviewApi = (nodeUuid: string, previewId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/maintenance-previews/docker/${previewId}`))
export const executeDockerMaintenancePreviewApi = (nodeUuid: string, previewId: string, data: { snapshot_sha256: string; resource_ids: string[]; allow_volume_deletion?: boolean; idempotency_key: string }) =>
  axios.post(apiNodesPath(`/${nodeUuid}/maintenance-previews/docker/${previewId}/execute`), data)
export const createPackageCacheMaintenancePreviewApi = (nodeUuid: string, idempotencyKey: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/maintenance-previews/package-cache`), { idempotency_key: idempotencyKey })
export const getPackageCacheMaintenancePreviewApi = (nodeUuid: string, previewId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/maintenance-previews/package-cache/${previewId}`))
export const executePackageCacheMaintenancePreviewApi = (nodeUuid: string, previewId: string, data: { snapshot_sha256: string; resource_ids: string[]; allow_volume_deletion?: boolean; idempotency_key: string }) =>
  axios.post(apiNodesPath(`/${nodeUuid}/maintenance-previews/package-cache/${previewId}/execute`), data)
export const cancelNodeMaintenancePreviewApi = (nodeUuid: string, kind: NodeMaintenancePreviewKind, previewId: string, idempotencyKey: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/maintenance-previews/${kind}/${previewId}/cancel`), { idempotency_key: idempotencyKey })

export interface PatchBaselineRule { name: string; version?: string; source?: string }
export interface PatchBaseline {
  baseline_id: string; name: string; description: string; platform?: string; package_manager?: string; required_packages?: PatchBaselineRule[]; prohibited_packages?: PatchBaselineRule[]; enabled: boolean
  target_group_ids?: number[]; required_tags?: string[]; minimum_kernel_version?: string; minimum_agent_version?: string
  os_support_ends_at?: string | null; maintenance_grace_until?: string | null
}
export interface NodePatchAssessment { assessment_id: string; baseline_id: string; status: 'compliant' | 'noncompliant' | 'unknown'; summary: Record<string, number | boolean>; findings: Array<{ name: string; status: string; expected_version: string; actual_version: string; maintenance_deferred?: boolean }> }
export interface NodePatchPosture { totals: { nodes: number; assessments: number; compliant: number; noncompliant: number; unknown: number; reboot_required: number; os_support_ended: number; coverage_percent: number }; baselines: Array<{ baseline_id: string; name: string; assessments: number; compliant: number; noncompliant: number; unknown: number }>; group_distribution: Array<{ group_id: number; group_name: string; count: number }>; platform_distribution: Array<{ platform: string; count: number }>; finding_status_distribution: Array<{ status: string; count: number }> }
export const listPatchBaselinesApi = () => axios.get(apiNodesPath('/patch-baselines'))
export const createPatchBaselineApi = (payload: { name: string; description?: string; platform?: string; package_manager?: string; required_packages: PatchBaselineRule[]; prohibited_packages?: PatchBaselineRule[]; target_group_ids?: number[]; required_tags?: string[]; minimum_kernel_version?: string; minimum_agent_version?: string; os_support_ends_at?: string | null; maintenance_grace_until?: string | null; enabled?: boolean }) => axios.post(apiNodesPath('/patch-baselines'), payload)
export const getPatchPostureApi = () => axios.get(apiNodesPath('/patch-posture'))
export const getNodePatchAssessmentsApi = (nodeUuid: string) => axios.get(apiNodesPath(`/${nodeUuid}/patch-assessments`))
export const createNodePatchAssessmentApi = (nodeUuid: string, baselineId: string) => axios.post(apiNodesPath(`/${nodeUuid}/patch-assessments`), { baseline_id: baselineId })

export interface NodeVulnerabilitySource {
  source_id: string
  provider_id: string
  configuration?: Record<string, unknown>
  enabled: boolean
  config_version: number
  provider_available: boolean
  created_at: string
  updated_at: string
}

export interface NodeVulnerabilityScan {
  scan_id: string
  node_uuid: string
  sbom_id: string
  source_id: string
  source_config_version: number
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  summary: { package_count?: number; finding_count?: number; confirmed_count?: number; possible_count?: number }
  error_code: string
  error_message: string
  created_at: string
  completed_at: string | null
}

export interface NodeVulnerabilityFinding {
  finding_id: string
  scan_id: string
  source_id: string
  vulnerability_id: string
  match_status: 'confirmed' | 'possible'
  confidence: 'confirmed' | 'possible' | ''
  severity: 'critical' | 'high' | 'medium' | 'low' | 'unknown'
  summary: string
  source_data_version: string
  match_rule: string
  package_name: string
  package_version: string
  package_source: string
  fixed_version: string
  patch_available: boolean
  source_updated_at: string | null
  created_at: string
}

export const listNodeVulnerabilitySourcesApi = () => axios.get(apiNodesPath('/vulnerability-sources'))
export const createNodeVulnerabilitySourceApi = (payload: Pick<NodeVulnerabilitySource, 'provider_id' | 'configuration' | 'enabled'>) =>
  axios.post(apiNodesPath('/vulnerability-sources'), payload)
export const updateNodeVulnerabilitySourceApi = (sourceId: string, payload: Pick<NodeVulnerabilitySource, 'provider_id' | 'configuration' | 'enabled'>) =>
  axios.put(apiNodesPath(`/vulnerability-sources/${sourceId}`), payload)
export const listNodeVulnerabilityScansApi = (nodeUuid: string) => axios.get(apiNodesPath(`/${nodeUuid}/vulnerability-scans`))
export const createNodeVulnerabilityScanApi = (nodeUuid: string, sourceId: string, idempotencyKey: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/vulnerability-scans`), { source_id: sourceId, idempotency_key: idempotencyKey })
export const listNodeVulnerabilityFindingsApi = (nodeUuid: string) => axios.get(apiNodesPath(`/${nodeUuid}/vulnerabilities`))

export type NodeSystemManagementDomain = 'service' | 'firewall'
export type NodeSystemManagementOperation =
  | 'list' | 'detail' | 'start' | 'stop' | 'restart' | 'reload' | 'enable' | 'disable' | 'logs'
  | 'status' | 'preview' | 'create' | 'update' | 'delete' | 'set_default_policy'

export interface NodeFirewallRuleDraft {
  name: string
  direction: 'in' | 'out'
  action: 'allow' | 'deny' | 'reject'
  protocol?: 'tcp' | 'udp' | 'icmp' | 'any'
  source_addresses?: string[]
  destination_addresses?: string[]
  source_ports?: string[]
  destination_ports?: string[]
  interfaces?: string[]
  address_family?: 'ipv4' | 'ipv6' | 'any'
  persistent?: boolean
  description?: string
}

export interface NodeSystemManagementRequest {
  domain: NodeSystemManagementDomain
  operation: NodeSystemManagementOperation
  resource_id?: string
  service_ids?: string[]
  rule?: NodeFirewallRuleDraft
  preview_operation?: 'create' | 'update' | 'delete' | 'set_default_policy'
  idempotency_key: string
}

export const getNodeSystemManagementCapabilitiesApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-management/capabilities`))
export const refreshNodeSystemManagementCapabilitiesApi = (nodeUuid: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-management/capabilities/refresh`), {})
export const listNodeSystemManagementOperationsApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-management/operations`))
export const createNodeSystemManagementOperationApi = (nodeUuid: string, data: NodeSystemManagementRequest) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-management/operations`), data)
export const confirmNodeSystemManagementRollbackApi = (nodeUuid: string, operationId: string, confirmationToken: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-management/operations/${operationId}/rollback-confirm`), { confirmation_token: confirmationToken })

export const getNodeInfoApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}`))

export interface NodeStorageOperationRequest {
  operation: string
  target_fingerprint?: string
  payload?: Record<string, unknown>
  confirmation?: string
  /** 破坏性操作的二次验证码（strict OTP）。 */
  code?: string
  idempotency_key: string
}

export const getNodeStorageInventoryApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/storage/inventory`))
export const collectNodeStorageInventoryApi = (nodeUuid: string, idempotencyKey: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/storage/inventory/collect`), { idempotency_key: idempotencyKey })
export const getNodeStorageHealthApi = (nodeUuid: string, deviceFingerprint = "", limit = 200) => {
  const query = new URLSearchParams({ limit: String(limit) })
  if (deviceFingerprint) query.set("device_fingerprint", deviceFingerprint)
  return axios.get(apiNodesPath(`/${nodeUuid}/storage/health?${query.toString()}`))
}
export const getNodeStorageOverviewApi = () =>
  axios.get(apiNodesPath("/storage/overview"))
export const listNodeStorageOperationsApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/storage/operations`))
export const createNodeStorageOperationApi = (nodeUuid: string, data: NodeStorageOperationRequest) =>
  axios.post(apiNodesPath(`/${nodeUuid}/storage/operations`), data)
export const getNodeStorageOperationApi = (nodeUuid: string, operationId: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/storage/operations/${operationId}`))
export const cancelNodeStorageOperationApi = (nodeUuid: string, operationId: string) =>
  axios.post(apiNodesPath(`/${nodeUuid}/storage/operations/${operationId}/cancel`), {})
export const getNodeStorageConfigApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/storage/config`))
export const updateNodeStorageConfigApi = (
  nodeUuid: string,
  data: { data_root: string; migrate_existing: boolean; idempotency_key: string },
) => axios.put(apiNodesPath(`/${nodeUuid}/storage/config`), data)
export const listNodeStorageReservationsApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/storage/reservations`))
export const createNodeStorageReservationApi = (
  nodeUuid: string,
  data: { mount_point: string; owner_plugin: string; owner_ref?: string; reserved_bytes: number; note?: string },
) => axios.post(apiNodesPath(`/${nodeUuid}/storage/reservations`), data)
export const releaseNodeStorageReservationApi = (nodeUuid: string, reservationId: string) =>
  axios.delete(apiNodesPath(`/${nodeUuid}/storage/reservations/${reservationId}`))

// 系统用户管理（节点侧受管用户）
// ---------------------------------------------------------------------------

/** 系统用户查询请求体。 */
export interface SystemUserQueryRequest {
  source?: "all" | "managed" | "system"
  tags?: string[]
  statuses?: string[]
  include_usage?: boolean
  page?: number
  pageSize?: number
  idempotency_key: string
}

/** 受管用户创建请求体。 */
export interface SystemUserCreateRequest {
  node_uuid: string
  username: string
  shell?: string
  extra_groups?: string[]
  tags?: string[]
  create_home?: boolean
  note?: string
  idempotency_key: string
}

/** 受管用户修改请求体。 */
export interface SystemUserUpdateRequest {
  node_uuid: string
  username: string
  shell?: string
  extra_groups?: string[]
  locked?: boolean
  note?: string
  idempotency_key: string
}

/** 受管用户删除请求体。 */
export interface SystemUserDeleteRequest {
  node_uuid: string
  username: string
  remove_home?: boolean
  idempotency_key: string
}

/** 批量清理请求体。 */
export interface SystemUserCleanupRequest {
  node_uuid: string
  usernames: string[]
  force?: boolean
  idempotency_key: string
}

/** 提交系统用户查询，返回操作句柄（前端按 operation_id 轮询）。 */
export const querySystemUsersApi = (nodeUuid: string, data: SystemUserQueryRequest, signal?: AbortSignal) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-users`), data, { signal })
/** 创建受管用户。 */
export const createSystemUserApi = (nodeUuid: string, data: SystemUserCreateRequest) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-users/operations`), data)
/** 修改受管用户。 */
export const updateSystemUserApi = (nodeUuid: string, data: SystemUserUpdateRequest) =>
  axios.patch(apiNodesPath(`/${nodeUuid}/system-users/operations`), data)
/** 删除受管用户。 */
export const deleteSystemUserApi = (nodeUuid: string, data: SystemUserDeleteRequest) =>
  axios.delete(apiNodesPath(`/${nodeUuid}/system-users/operations`), { data })
/** 批量清理受管用户。 */
export const cleanupSystemUsersApi = (nodeUuid: string, data: SystemUserCleanupRequest) =>
  axios.post(apiNodesPath(`/${nodeUuid}/system-users/cleanup`), data)
/** 读取单条操作的状态与结果。 */
export const getSystemUserOperationApi = (nodeUuid: string, operationId: string, signal?: AbortSignal) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-users/operations/${operationId}`), { signal })
/** 列出最近的系统用户操作。 */
export const listSystemUserOperationsApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${nodeUuid}/system-users/history`))

/** 申请节点一次性 WebSocket 票据（kind: terminal | live）。 */
export const createNodeWsTicketApi = (nodeUuid: string, data: NodeWsTicketRequest) =>
  axios.post(apiNodesPath(`/${encodeURIComponent(nodeUuid)}/ws-ticket`), data)

/** 获取节点控制工作台初始概览与最新遥测快照。 */
export const getNodeOverviewApi = (nodeUuid: string) =>
  axios.get(apiNodesPath(`/${encodeURIComponent(nodeUuid)}/overview`))

export type NodeFileActionName = 'list' | 'read' | 'write' | 'mkdir' | 'delete' | 'rename' | 'chmod' | 'upload'

/** 通过同步 REST API 执行节点文件管理操作。 */
export const executeNodeFileActionApi = (
  nodeUuid: string,
  action: NodeFileActionName,
  data: Record<string, unknown> = {},
) => axios.post(apiNodesPath(`/${encodeURIComponent(nodeUuid)}/files/actions/${encodeURIComponent(action)}`), data)

/** 获取节点实时进程列表。 */
export const getNodeProcessesApi = (
  nodeUuid: string,
  params: Record<string, unknown> = {},
  signal?: AbortSignal,
) => axios.get(apiNodesPath(`/${encodeURIComponent(nodeUuid)}/processes`), { params, signal })

/** 终止节点进程或进程树。 */
export const killNodeProcessApi = (
  nodeUuid: string,
  data: { pid: number; tree_mode?: boolean },
) => axios.post(apiNodesPath(`/${encodeURIComponent(nodeUuid)}/processes/kill`), data)

/** 查询节点历史性能记录。 */
export const getNodePerformanceRecordsApi = (
  nodeUuid: string,
  params: { device?: string; start_time?: string; end_time?: string } = {},
  signal?: AbortSignal,
) => axios.get(apiNodesPath(`/${encodeURIComponent(nodeUuid)}/performance/records`), { params, signal })

export default {
  del_node,
  reset_token,
  add_node,
  edit_node,
  get_node_info,
  getNodeInfoApi,
  getNodeDeletePreflightApi,
  deleteNodeApi,
  batchDeleteNodesApi,
  listAgentReleasesApi,
  smartUpgradeNodeAgentApi,
  triggerNodeAgentUpgradeApi,
  batchUpgradeNodeAgentsApi,
  listNodeNetworkDiagnosticsApi,
  listNodeDiagnosticJobsApi,
  createNodeWsTicketApi,
  getNodeOverviewApi,
  executeNodeFileActionApi,
  getNodeProcessesApi,
  killNodeProcessApi,
  getNodePerformanceRecordsApi,
  get_base_node_list,
  save_import_node_list,
  saveImportNodesApi,
  validateNodeNamesApi,
  consume_import_node_config_ticket,
  generate_node_config_pack,
  getNodeListApi,
  getNodeEventListApi,
  getNodeDisksApi,
  getNodeAlarmApi,
  updateNodeAlarmApi,
  createRemoteDesktopSessionApi,
  createRemoteDesktopConnectTicketApi,
  closeRemoteDesktopSessionApi,
  getNodeEventDetailApi,
  querySystemUsersApi,
  createSystemUserApi,
  updateSystemUserApi,
  deleteSystemUserApi,
  cleanupSystemUsersApi,
  getSystemUserOperationApi,
  listSystemUserOperationsApi
}

// ---------------------------------------------------------------------------
