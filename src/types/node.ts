/**
 * Shared type definitions for node-related data structures.
 */

export interface NodeBasicInfo {
  /** Node UUID returned by both list and detail APIs. */
  uuid: string
  node_uuid: string
  /** Node display name returned by both list and detail APIs. */
  name: string
  node_name: string
  description?: string
  node_desc?: string
  node_description?: string
  status?: string
  ip?: string
  tags?: string[]
  node_tags?: string[]
  group?: string | number | null
  node_group?: NodeGroupSummary | string | number | null
  group_name?: string
  os_type?: string
  agent_version?: string
  latest_agent_version?: string
  upgrade_available?: boolean
  delete_state?: 'none' | 'uninstalling' | 'uninstall_failed'
  delete_task_id?: string
  maintenance_window?: {
    window_id?: string
    status?: string
    reason?: string
    expires_at?: string | null
  } | null
  last_heartbeat?: string
  created_at?: string
  updated_at?: string
  enable_auth_restrictions?: boolean
  creator?: string | null
  baseData?: NodeBaseData
  auth_restrictions?: NodeAuthRestrictions
}

export interface NodeGroupSummary {
  group_id: string | number
  group_name: string
}

export interface NodeBaseData {
  platform?: string | null
  hostname?: string | null
  online?: boolean | null
  cpu_usage?: string
  memory_used?: string
}

export interface NodeAlarmConfig {
  enabled?: boolean
  cpu_threshold?: number
  memory_threshold?: number
  disk_threshold?: number
  [key: string]: unknown
}

export interface NodeAlarm {
  uuid: string
  node_uuid: string
  type: string
  message: string
  severity: string
  created_at: string
  [key: string]: unknown
}

export interface NodeDiskInfo {
  device: string
  mount_point: string
  total: number
  used: number
  free: number
  percent: number
  [key: string]: unknown
}

export interface NodeEvent {
  id: string | number
  node_uuid: string
  event_type: string
  message: string
  level: string
  created_at: string
  [key: string]: unknown
}

export interface NodeRemoteDesktopSession {
  session_id: string
  node_uuid: string
  protocol: string
  status: string
  created_at: string
  [key: string]: unknown
}

export interface NodeAuthRestrictions {
  allowed_ips?: string[]
  [key: string]: unknown
}

export interface NodeImportItem {
  node_name: string
  node_token?: string
  node_url?: string
  [key: string]: unknown
}

/**
 * Tuple format: [name, tags, url, token, selected, group, description]
 */
export type NodeImportTuple = [string, string[], string | null, string | null, boolean, string | null, string | null]

export type NodeImportData = NodeImportItem | NodeImportTuple

export interface NodeGroup {
  group_id: string | number
  group_name: string
  group_desc?: string
  group_leader?: string | number | null
  group_nodes?: Array<string | number>
  rules?: GroupRule[]
  [key: string]: unknown
}

export interface GroupRule {
  id?: string | number
  name?: string
  command?: string
  action?: string
  [key: string]: unknown
}

export interface NodeTag {
  tag: string
  [key: string]: unknown
}
