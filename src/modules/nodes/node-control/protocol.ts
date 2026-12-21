/** Node control protocol types — 与后端 action registry 对齐 */

export interface NodeControlSystemInfo {
  hostname: string
  system_type: string
  system_version: string
  system_build_version: string
  system_boot_time: string
  cpu_architecture: string
  memory_total: number | string
  swap_total: number | string
  core_count: number
  processor_count: number
  [key: string]: unknown
}

export interface NodeControlBaseInfo {
  node_uuid: string
  node_name: string
  node_online: boolean
  node_description: string | null
  node_group_id: number | null
  node_group: string | null
  node_tags: unknown[]
  node_system_info: NodeControlSystemInfo | null
  /** 节点握手持久化的功能开关集合（safe flag）。前端据此隐藏节点侧未启用的功能域。 */
  safe_flags: Record<string, unknown> | null
  agent_version?: string
  latest_agent_version?: string
  upgrade_available?: boolean
  delete_state?: 'none' | 'uninstalling' | 'uninstall_failed'
  delete_task_id?: string
  maintenance_window?: {
    window_id: string
    status: string
    reason?: string
    expires_at?: string | null
  } | null
  [key: string]: unknown
}

export interface NodeControlInitPayload {
  base_info: NodeControlBaseInfo
  usage: unknown | null
}

export interface NodeControlStatusPayload {
  node_uuid?: string
  node_name?: string
  node_online?: boolean
  [key: string]: unknown
}

export interface NodeControlProcessListPayload {
  process_list: unknown[]
  [key: string]: unknown
}

export interface NodeControlPerformancePayload {
  device: string
  start_time: string
  end_time: string
  usage_data: unknown[]
  [key: string]: unknown
}

export interface TerminalLoginRequest {
  node_uuid?: string
  username?: string
  cols: number
  rows: number
}

export type TerminalInputRequest = string

export interface TerminalResizeRequest {
  session_id: string
  cols: number
  rows: number
}

export interface ProcessListLoadRequest {
  tree_mode?: boolean
}

export interface ProcessKillRequest {
  pid: number
  tree?: boolean
}

export interface FileActionRequest {
  action: string
  path: string
  target?: string
  content?: string
  mode?: string
}

export interface DockerActionRequest {
  resource: string
  operation: string
  [key: string]: unknown
}

export interface RemoteDesktopCreateRequest {
  protocol: 'rdp' | 'vnc'
  host: string
  port: number
  ttl?: number
}

export interface PerformanceQueryRequest {
  device?: string
  start_time?: string
  end_time?: string
}

export interface NodeControlMessage {
  action: string
  data?: unknown
  _sign?: {
    signature: string
    timestamp: number
    nonce: string
  }
}

export interface NodeControlInboundMessageMap {
  init: NodeControlInitPayload
  /** 客户端补读概览后自行合成的事件，网关不会推送。 */
  'overview:refresh': NodeControlInitPayload
  'node:update_usage_data': unknown
  'node:online': NodeControlStatusPayload | undefined
  'node:offline': NodeControlStatusPayload | undefined
  'node:system_operation_status': unknown
  'node:system_management_status': unknown
  'process_list:show': NodeControlProcessListPayload | unknown[]
  'performance_record:show': NodeControlPerformancePayload
  'terminal:output': string | { data?: string }
  'terminal:ready': unknown
  'terminal:login_failed': unknown
  'terminal:error': { code?: string; operation?: string }
  'remote_desktop:session_created': Record<string, unknown>
  'remote_desktop:ready': Record<string, unknown>
  'remote_desktop:error': Record<string, unknown>
  'remote_desktop:closed': Record<string, unknown>
}

export interface NodeControlOutboundMessageMap {
  'process_list:load': ProcessListLoadRequest
  'process_list:heartbeat': Record<string, never>
  'process_list:kill': ProcessKillRequest
  'performance_record:load': PerformanceQueryRequest
  'performance_record:get': PerformanceQueryRequest
  'terminal:login': Partial<TerminalLoginRequest>
  'terminal:input': TerminalInputRequest
  'terminal:resize': TerminalResizeRequest
  'terminal:close': undefined
  'docker:request': DockerActionRequest
  'remote_desktop:create': RemoteDesktopCreateRequest
}

export const isNodeControlMessage = (value: unknown): value is NodeControlMessage => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const action = (value as Record<string, unknown>).action
  return typeof action === 'string' && action.trim().length > 0
}
