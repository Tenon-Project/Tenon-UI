/**
 * Shared type definitions for cluster task / group task data structures.
 */

export interface ClusterTaskQueryParams {
  page?: number
  pageSize?: number
  search?: string
  status?: string
  [key: string]: unknown
}

export interface ClusterTaskEnableDisablePayload {
  uuid: string
  enabled?: boolean
  [key: string]: unknown
}

export interface SaveClusterTaskPayload {
  uuid?: string
  taskName?: string
  group?: string | number | null
  command?: string
  execCount?: string
  execType?: string | null
  execTime?: string
  execCycle?: Record<string, unknown>
  execInterval?: number
  execPath?: string | null
  enable?: boolean
}

export interface ClusterTaskResult {
  task_uuid: string
  node_uuid: string
  node_name?: string
  status: string
  output?: string
  exit_code?: number
  [key: string]: unknown
}

export interface ClusterTaskProgress {
  total: number
  completed: number
  failed: number
  running: number
  [key: string]: unknown
}

export interface RunCommandPayload {
  node_list?: string[]
  command?: string
  [key: string]: unknown
}

export interface ClusterCommandInfo {
  uuid: string
  command: string
  status: string
  created_at: string
  [key: string]: unknown
}

export interface ClusterTaskAuditQueryParams {
  page?: number
  pageSize?: number
  search?: string
  task_name?: string
  start_date?: string
  end_date?: string
  [key: string]: unknown
}

export interface GroupDependency {
  task_uuid: string
  depends_on: string
  [key: string]: unknown
}

export interface SetDependenciesPayload {
  upstream_uuids?: string[]
  condition?: string
  dependencies?: GroupDependency[]
  [key: string]: unknown
}
