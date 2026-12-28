/**
 * LuckPerms 架构前端权限类型定义。
 */

export type LocalizedText = string | Record<string, string>
export type PermissionRiskLevel = 'read' | 'write' | 'admin' | 'danger'
export type PermissionContexts = Record<string, string>

export interface PermissionCatalogItem {
  code: string
  moduleId: string
  categoryId: string
  labelKey: string
  descriptionKey: string
  labelI18n: Record<string, string>
  descriptionI18n: Record<string, string>
  riskLevel: PermissionRiskLevel | string
  source: 'core' | 'plugin'
}

export interface PermissionContextOption {
  key: string
  labelKey: string
  descriptionKey: string
  owner: string
}

export interface PresetNodeEntry {
  node: string
  value: boolean
}

export interface PermissionPreset {
  key: string
  moduleId: string
  title: LocalizedText
  description?: LocalizedText
  icon: string
  codes: string[]
  nodes: PresetNodeEntry[]
  source: 'core' | 'plugin'
  order: number
}

export interface PermissionNodeItem {
  id?: number
  node: string
  value: boolean
  contexts: PermissionContexts
  expiresAt?: string | null
  remark?: string
  createdAt?: string
  updatedAt?: string
}

export interface GroupInheritanceLink {
  id?: number
  parentId: number
  parentKey?: string
  parentName?: string
  parentNameKey?: string
  parentWeight?: number
  contexts: PermissionContexts
  expiresAt?: string | null
}

export interface EffectivePermissionEntry {
  allowed: boolean
  value: boolean | null
  reason: string
  sourceGroupKey: string
  sourceGroupName: string
  matchedNode: string
  weight: number
  inheritanceChain: string[]
  expiresAt?: string | null
}

export interface PermissionGroupSummary {
  id: number
  key: string
  name: string
  nameKey?: string
  description?: string
  weight: number
  badgeColor?: string
  builtin: boolean
  disable: boolean
  creator?: string | null
  createdAt?: string
  updatedAt?: string
  revision?: number
  memberCount: number
  nodeCount: number
  parents: string[]
}

export interface PermissionGroupMemberPreview {
  membershipId?: number
  id: number
  userName: string
  realName?: string | null
  email?: string | null
  disable?: boolean
  contexts: PermissionContexts
  expiresAt?: string | null
}

export interface PermissionGroupDetail extends PermissionGroupSummary {
  parentLinks: GroupInheritanceLink[]
  nodes: PermissionNodeItem[]
  members?: PermissionGroupMemberPreview[]
  effectivePermissions: Record<string, EffectivePermissionEntry>
}

export interface UserGroupMembershipItem {
  id?: number
  groupId: number
  groupKey?: string
  groupName?: string
  groupNameKey?: string
  weight?: number
  badgeColor?: string
  builtin?: boolean
  disable?: boolean
  contexts: PermissionContexts
  expiresAt?: string | null
}

export interface UserPermissionDetail {
  userId: number
  userName: string
  realName?: string | null
  isSuperuser: boolean
  maxWeight: number
  revision?: number
  groups: UserGroupMembershipItem[]
  nodes: PermissionNodeItem[]
  effectivePermissions: Record<string, EffectivePermissionEntry>
}

export interface MatchedRuleTrace {
  node: string
  value: boolean
  sourceType: 'user' | 'group'
  sourceGroupKey: string
  sourceGroupName: string
  weight: number
  depth: number
  inheritanceChain: string[]
  contexts: PermissionContexts
  nodeSpecificity: number
  contextSpecificity: number
}

export interface PermissionCheckResult {
  userId: number
  userName: string
  allowed: boolean
  code: string
  value: boolean | null
  reason: string
  matchedRule: MatchedRuleTrace | null
  overriddenRules: MatchedRuleTrace[]
  queryContexts: PermissionContexts
}

export interface PermissionTrackStep {
  order: number
  groupId: number
  groupKey: string
  groupName: string
  groupNameKey?: string
  weight: number
  badgeColor?: string
}

export interface PermissionTrack {
  id: number
  key: string
  name: string
  nameKey?: string
  description?: string
  builtin: boolean
  createdAt?: string
  updatedAt?: string
  steps: PermissionTrackStep[]
}

export interface InheritanceGraphData {
  nodes: Array<{
    id: number
    key: string
    name: string
    nameKey?: string
    weight: number
    badgeColor?: string
    builtin: boolean
    disable: boolean
  }>
  edges: Array<{
    id: number
    childId: number
    parentId: number
    contexts: PermissionContexts
    expiresAt?: string | null
  }>
}

export interface CompiledRuleSnapshot {
  node: string
  value: boolean
  source_type: 'user' | 'group'
  source_group_id: number | null
  source_group_key: string
  source_group_name: string
  weight: number
  depth: number
  inheritance_chain: string[]
  contexts: PermissionContexts
  expires_at_ts: number | null
}

export interface CompiledMembershipSnapshot {
  group_id: number
  group_key: string
  group_name: string
  weight: number
  badge_color: string
  builtin: boolean
  contexts: PermissionContexts
  expires_at_ts: number | null
}

export interface UserPermissionSnapshot {
  user_id: number
  is_superuser: boolean
  max_weight: number
  memberships: CompiledMembershipSnapshot[]
  rules: CompiledRuleSnapshot[]
  earliest_expiry_ts: number | null
}

export interface GroupCreatePayload {
  name: string
  key?: string
  description?: string
  weight?: number
  badgeColor?: string
  disable?: boolean
  parentIds?: number[]
  parents?: Array<Pick<GroupInheritanceLink, 'parentId' | 'contexts' | 'expiresAt'>>
  nodes?: Array<{
    node: string
    value: boolean
    contexts?: PermissionContexts
    expiresAt?: string | null
    remark?: string
  }>
}

export interface GroupUpdatePayload {
  name?: string
  description?: string
  weight?: number
  badgeColor?: string
  disable?: boolean
  parents?: Array<Pick<GroupInheritanceLink, 'parentId' | 'contexts' | 'expiresAt'>>
  nodes?: Array<{
    node: string
    value: boolean
    contexts?: PermissionContexts
    expiresAt?: string | null
    remark?: string
  }>
  expectedUpdatedAt?: string | null
  expectedRevision?: number | null
}

export interface UserBundleUpdatePayload {
  groups?: Array<Pick<UserGroupMembershipItem, 'groupId' | 'contexts' | 'expiresAt'>>
  nodes?: Array<{
    node: string
    value: boolean
    contexts?: PermissionContexts
    expiresAt?: string | null
    remark?: string
  }>
  expectedRevision?: number | null
}
