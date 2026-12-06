/**
 * Shared type definitions for audit log data structures.
 */

export interface AuditLogQueryParams {
  page?: number
  pageSize?: number
  search?: string
  start_date?: string
  end_date?: string
  user?: string
  module?: string
  moduleId?: string
  action?: string | number
  actionId?: string
  category?: string
  severity?: string
  node?: string
  node_id?: string
  resource_type?: string
  target_id?: string
  weekday?: number
  hour?: number
  date_range?: {
    start?: string
    end?: string
  }
  [key: string]: unknown
}

export interface AuditRegistryCategory {
  id: string
  labelKey?: string
  label?: string
  order?: number
}

export interface AuditRegistryModule {
  id: string
  moduleId: string
  labelKey?: string
  label?: string
  category: string
  permissionToView?: string
  pluginId?: string
}

export interface AuditRegistryAction {
  id: string
  auditModuleId: string
  moduleId: string
  labelKey?: string
  label?: string
  severity: string
  sensitive?: boolean
  requiresActor?: boolean
  description?: string
  pluginId?: string
  payloadSchemaId?: string | null
  descriptionKey?: string
  messageKey?: string
  messageParamsSchema?: string[]
}

export interface AuditPayloadField {
  name: string
  type: string
  labelKey: string
  label?: string
  redact?: boolean
  indexable?: boolean
  pii?: boolean
  enum?: string[]
}

export interface AuditListColumn {
  key: string
  labelKey: string
  label?: string
  width?: number
  component?: string
  sortable?: boolean
  filterable?: boolean
}

export interface AuditPayloadSchema {
  schemaId: string
  version: number
  fields: AuditPayloadField[]
  listColumns: AuditListColumn[]
  detailComponent?: string
  listComponent?: string
}

export interface AuditRegistry {
  categories: AuditRegistryCategory[]
  modules: AuditRegistryModule[]
  actions: AuditRegistryAction[]
  schemas?: AuditPayloadSchema[]
}

export interface OperationLogItem {
  id: string | number
  user: string
  action: string
  resource?: string
  ip?: string
  created_at: string
  time?: string
  module?: string
  content?: string
  payload?: Record<string, unknown>
  payloadSchemaId?: string
  payloadSchemaVersion?: number
  targetType?: string
  targetId?: string
  relatedNodeUuid?: string
  relatedUserId?: number | null
  [key: string]: unknown
}

export interface SystemLogItem {
  id: string | number
  level: string
  message: string
  module?: string
  created_at: string
  [key: string]: unknown
}

export interface AccessLogItem {
  id: string | number
  user: string
  ip: string
  method?: string
  path?: string
  status_code?: number
  created_at: string
  [key: string]: unknown
}

export interface FileChangeLogItem {
  id: string | number
  user: string
  node_name?: string
  file_path: string
  action: string
  created_at: string
  [key: string]: unknown
}

export interface UserSessionLogItem {
  id: string | number
  user: string
  time: string
  action: number
  ip: string
  [key: string]: unknown
}

export interface NodeSessionLogItem {
  id: string | number
  name: string
  time: string
  action: number
  ip: string
  [key: string]: unknown
}

export interface TerminalNodeItem {
  node_uuid: string
  node_name: string
  node_type?: string
  [key: string]: unknown
}
