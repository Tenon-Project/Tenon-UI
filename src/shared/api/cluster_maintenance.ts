import axios from '@/shared/api/http'

const basePath = '/api/cluster-maintenance-runs/'

export type ClusterMaintenanceActionType = 'system_maintenance' | 'system_operation' | 'system_management' | 'maintenance_preview' | 'package_cache_preview' | 'agent_upgrade'

export interface ClusterMaintenanceHealthGate {
  result_id: string
  check_name: string
  status: string
  attempt: number
  result: Record<string, unknown>
  checked_at: string | null
  deadline_at: string | null
  manual_release_reason: string
}

export interface ClusterMaintenanceBatch {
  batch_id: string
  ordinal: number
  status: string
  attempt: number
  target_snapshot: Array<{ node_uuid: string; name?: string }>
  health_deadline_at: string | null
  manual_release_reason: string
  manual_released_at: string | null
  nodes: Array<{ node_run_id: string; node_uuid: string; status: string; attempt: number; error_message: string; recovery_action?: Record<string, unknown> }>
  health_gates: ClusterMaintenanceHealthGate[]
}

export interface ClusterMaintenanceRun {
  run_id: string
  action_type: ClusterMaintenanceActionType
  action_snapshot: Record<string, unknown>
  target_snapshot: Array<{ node_uuid: string; name?: string }>
  batch_policy: { batch_size?: number; batch_percentage?: number | null; requested_batch_size?: number; effective_batch_size?: number; max_concurrent?: number | null; batch_interval_seconds?: number; canary?: boolean; max_unavailable?: number; health_policy?: ClusterMaintenanceHealthPolicy }
  status: string
  failure_reason: string
  deadline_at: string
  created_at: string
  batches: ClusterMaintenanceBatch[]
}

export interface ClusterMaintenanceTimelineItem {
  audit_id: number
  phase: string
  status: string
  content: string
  time: string
}

export interface ClusterMaintenanceCreateRequest {
  node_uuids: string[]
  action_type: ClusterMaintenanceActionType
  action_snapshot: Record<string, unknown>
  batch_size: number
  batch_percentage?: number | null
  max_concurrent?: number | null
  batch_interval_seconds?: number
  health_policy?: ClusterMaintenanceHealthPolicy
  canary: boolean
  max_unavailable: number
  deadline_minutes: number
  idempotency_key: string
}

export interface ClusterMaintenanceHealthPolicy {
  minimum_agent_version?: string
  require_time_synchronized?: boolean
  timeout_seconds?: number
  retry_interval_seconds?: number
  max_attempts?: number
}

export const listClusterMaintenanceRunsApi = () => axios.get(basePath)
export const createClusterMaintenanceRunApi = (payload: ClusterMaintenanceCreateRequest) => axios.post(basePath, payload)
export const getClusterMaintenanceRunApi = (runId: string) => axios.get(`${basePath}${runId}/`)
export const getClusterMaintenanceRunTimelineApi = (runId: string) => axios.get(`${basePath}${runId}/timeline/`)
export const cancelClusterMaintenanceRunApi = (runId: string) => axios.post(`${basePath}${runId}/cancel/`, {})
export const releaseClusterMaintenanceBatchApi = (runId: string, batchId: string, reason: string) =>
  axios.post(`${basePath}${runId}/batches/${batchId}/manual-release/`, { reason })
