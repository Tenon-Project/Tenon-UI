/**
 * LP 权限管理 API 客户端（不依赖任何 UI / toast / Vuetify 组件）。
 */
import axios from '@/shared/api/http'
import type {
  GroupCreatePayload,
  GroupInheritanceLink,
  GroupUpdatePayload,
  InheritanceGraphData,
  PermissionCatalogItem,
  PermissionCheckResult,
  PermissionContextOption,
  PermissionContexts,
  PermissionGroupDetail,
  PermissionGroupSummary,
  PermissionNodeItem,
  PermissionPreset,
  PermissionTrack,
  UserBundleUpdatePayload,
  UserGroupMembershipItem,
  UserPermissionDetail,
} from '@/types/permission'

export interface PaginatedGroupList {
  maxPage: number
  currentPage: number
  total: number
  list: PermissionGroupSummary[]
}

async function getCatalog(): Promise<PermissionCatalogItem[]> {
  const res = await axios.get('/api/permissions/catalog')
  const items = res?.data?.items
  return Array.isArray(items) ? (items as PermissionCatalogItem[]) : []
}

async function getContexts(): Promise<PermissionContextOption[]> {
  const res = await axios.get('/api/permissions/contexts')
  const items = res?.data?.items
  return Array.isArray(items) ? (items as PermissionContextOption[]) : []
}

async function getPresets(): Promise<PermissionPreset[]> {
  const res = await axios.get('/api/permissions/presets')
  return Array.isArray(res?.data) ? (res.data as PermissionPreset[]) : []
}

export interface PermissionGroupListFilters {
  status?: 'all' | 'enabled' | 'disabled'
  builtin?: 'all' | 'builtin' | 'custom'
}

async function listGroups(
  search = '',
  page = 1,
  pageSize = 50,
  filters?: PermissionGroupListFilters,
): Promise<PaginatedGroupList> {
  const params: Record<string, unknown> = { search, page, pageSize }
  if (filters?.status && filters.status !== 'all') params.status = filters.status
  if (filters?.builtin && filters.builtin !== 'all') params.builtin = filters.builtin
  const res = await axios.get('/api/permissions/groups', { params })
  const data = res?.data ?? {}
  return {
    maxPage: Number(data.maxPage ?? 0),
    currentPage: Number(data.currentPage ?? page),
    total: Number(data.total ?? 0),
    list: Array.isArray(data.list) ? (data.list as PermissionGroupSummary[]) : [],
  }
}

async function getGroupDetail(groupId: number | string): Promise<PermissionGroupDetail> {
  const res = await axios.get(`/api/permissions/groups/${groupId}`)
  return res.data as PermissionGroupDetail
}

async function createGroup(payload: GroupCreatePayload): Promise<PermissionGroupDetail> {
  const res = await axios.post('/api/permissions/groups', payload)
  return res.data as PermissionGroupDetail
}

async function updateGroup(groupId: number | string, payload: GroupUpdatePayload): Promise<PermissionGroupDetail> {
  const res = await axios.patch(`/api/permissions/groups/${groupId}`, payload)
  return res.data as PermissionGroupDetail
}

async function updateGroupBundle(groupId: number | string, payload: GroupUpdatePayload): Promise<PermissionGroupDetail> {
  const res = await axios.put(`/api/permissions/groups/${groupId}`, payload)
  return res.data as PermissionGroupDetail
}

async function deleteGroup(groupId: number | string, code: string): Promise<void> {
  await axios.delete(`/api/permissions/groups/${groupId}`, { data: { code } })
}

async function updateGroupNodes(
  groupId: number | string,
  payload: {
    replaceAll?: boolean
    upsert?: Array<Pick<PermissionNodeItem, 'node' | 'value' | 'contexts' | 'expiresAt' | 'remark'>>
    remove?: Array<{ id?: number; node?: string; contexts?: PermissionContexts }>
  },
): Promise<PermissionGroupDetail> {
  const res = await axios.put(`/api/permissions/groups/${groupId}/nodes`, payload)
  return res.data as PermissionGroupDetail
}

async function updateGroupParents(
  groupId: number | string,
  parents: Array<Pick<GroupInheritanceLink, 'parentId' | 'contexts' | 'expiresAt'>>,
): Promise<PermissionGroupDetail> {
  const res = await axios.put(`/api/permissions/groups/${groupId}/parents`, { parents })
  return res.data as PermissionGroupDetail
}

async function getInheritanceGraph(): Promise<InheritanceGraphData> {
  const res = await axios.get('/api/permissions/groups/graph')
  return res.data as InheritanceGraphData
}

async function getUserPermissions(userId: number | string): Promise<UserPermissionDetail> {
  const res = await axios.get(`/api/permissions/users/${userId}`)
  return res.data as UserPermissionDetail
}

async function updateUserGroups(
  userId: number | string,
  groups: Array<Pick<UserGroupMembershipItem, 'groupId' | 'contexts' | 'expiresAt'>>,
): Promise<UserPermissionDetail> {
  const res = await axios.put(`/api/permissions/users/${userId}/groups`, { groups })
  return res.data as UserPermissionDetail
}

async function updateUserNodes(
  userId: number | string,
  payload: {
    replaceAll?: boolean
    upsert?: Array<Pick<PermissionNodeItem, 'node' | 'value' | 'contexts' | 'expiresAt' | 'remark'>>
    remove?: Array<{ id?: number; node?: string; contexts?: PermissionContexts }>
  },
): Promise<UserPermissionDetail> {
  const res = await axios.put(`/api/permissions/users/${userId}/nodes`, payload)
  return res.data as UserPermissionDetail
}

async function updateUserBundle(
  userId: number | string,
  payload: UserBundleUpdatePayload,
): Promise<UserPermissionDetail> {
  const res = await axios.put(`/api/permissions/users/${userId}`, payload)
  return res.data as UserPermissionDetail
}

async function checkPermission(
  userId: number,
  permissionCode: string,
  contexts: PermissionContexts = {},
): Promise<PermissionCheckResult> {
  const res = await axios.post('/api/permissions/check', {
    userId,
    permission: permissionCode,
    contexts,
  })
  return res.data as PermissionCheckResult
}

async function listTracks(): Promise<PermissionTrack[]> {
  const res = await axios.get('/api/permissions/tracks')
  const items = res?.data?.items
  return Array.isArray(items) ? (items as PermissionTrack[]) : []
}

async function createTrack(payload: {
  name: string
  key?: string
  description?: string
  groupIds?: number[]
}): Promise<PermissionTrack> {
  const res = await axios.post('/api/permissions/tracks', payload)
  return res.data as PermissionTrack
}

async function updateTrack(
  trackId: number | string,
  payload: { name?: string; description?: string; groupIds?: number[] },
): Promise<PermissionTrack> {
  const res = await axios.put(`/api/permissions/tracks/${trackId}`, payload)
  return res.data as PermissionTrack
}

async function deleteTrack(trackId: number | string): Promise<void> {
  await axios.delete(`/api/permissions/tracks/${trackId}`)
}

async function promoteUser(
  trackId: number | string,
  userId: number,
  contexts: PermissionContexts = {},
): Promise<Record<string, unknown>> {
  const res = await axios.post(`/api/permissions/tracks/${trackId}/promote`, { userId, contexts })
  return (res?.data ?? {}) as Record<string, unknown>
}

async function demoteUser(
  trackId: number | string,
  userId: number,
  contexts: PermissionContexts = {},
): Promise<Record<string, unknown>> {
  const res = await axios.post(`/api/permissions/tracks/${trackId}/demote`, { userId, contexts })
  return (res?.data ?? {}) as Record<string, unknown>
}

export default {
  getCatalog,
  getContexts,
  getPresets,
  listGroups,
  getGroupDetail,
  createGroup,
  updateGroup,
  updateGroupBundle,
  deleteGroup,
  updateGroupNodes,
  updateGroupParents,
  getInheritanceGraph,
  getUserPermissions,
  updateUserGroups,
  updateUserNodes,
  updateUserBundle,
  checkPermission,
  listTracks,
  createTrack,
  updateTrack,
  deleteTrack,
  promoteUser,
  demoteUser,
}
