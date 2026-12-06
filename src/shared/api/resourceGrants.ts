/**
 * 资源作用域授权（ResourceGrant / ResourceRoleTemplate / 模拟排障）API 客户端。
 * 不依赖任何 UI / toast / Vuetify 组件。
 */
import axios from '@/shared/api/http'

export type ResourcePrincipalType = 'user' | 'permission_group'
export type ResourceScopeType = 'node' | 'node_group' | 'node_tag'
export type ResourceEffectType = 'allow' | 'deny'

export interface ResourceRoleTemplateItem {
  id: number
  key: string
  name: string
  nameKey: string
  description: string
  scopeKind: 'node' | 'node_group'
  permissionCodes: string[]
  impliedNodeRoleKey: string
  includePluginRoleHooks: boolean
  builtin: boolean
  createdAt: string | null
  updatedAt: string | null
}

export interface ResourceGrantItem {
  id: string
  principalType: ResourcePrincipalType
  principalId: number
  principalName: string
  scopeType: ResourceScopeType
  scopeId: string
  scopeName: string
  effect: ResourceEffectType
  roleTemplateKey: string
  roleTemplateName: string
  permissionCodes: string[]
  scheduleEnabled: boolean
  weekdays: number
  startTime: string | null
  endTime: string | null
  expiresAt: string | null
  note: string
  createdById: number | null
  createdAt: string | null
  updatedAt: string | null
}

export interface ResourceScopeCatalogItem {
  code: string
  moduleId: string
  categoryId: string
  labelKey: string
  descriptionKey: string
  labelI18n: Record<string, string>
  descriptionI18n: Record<string, string>
  riskLevel: 'read' | 'write' | 'admin' | 'danger'
  scopes: string[]
  defaultResourceRoles: string[]
  isPlugin: boolean
}

export interface ResourceGrantCreatePayload {
  principalType: ResourcePrincipalType
  principalId: number
  scopeType: ResourceScopeType
  scopeId: string
  effect?: ResourceEffectType
  roleTemplateKey?: string
  permissionCodes?: string[]
  scheduleEnabled?: boolean
  weekdays?: number
  startTime?: string | null
  endTime?: string | null
  expiresAt?: string | null
  note?: string
}

export interface ResourceGrantPatchPayload {
  effect?: ResourceEffectType
  roleTemplateKey?: string | null
  permissionCodes?: string[]
  scheduleEnabled?: boolean
  weekdays?: number
  startTime?: string | null
  endTime?: string | null
  expiresAt?: string | null
  note?: string
}

async function listGrants(params: {
  scopeType?: ResourceScopeType
  scopeId?: string
  principalType?: ResourcePrincipalType
  principalId?: number | string
  includeInherited?: boolean
}): Promise<{ grants: ResourceGrantItem[]; inheritedGrants: ResourceGrantItem[] }> {
  const res = await axios.get('/api/permissions/resource-grants', { params })
  const data = res?.data ?? {}
  return {
    grants: Array.isArray(data.grants) ? (data.grants as ResourceGrantItem[]) : [],
    inheritedGrants: Array.isArray(data.inheritedGrants) ? (data.inheritedGrants as ResourceGrantItem[]) : [],
  }
}

async function createGrant(payload: ResourceGrantCreatePayload): Promise<ResourceGrantItem> {
  const res = await axios.post('/api/permissions/resource-grants', payload)
  return res.data?.grant as ResourceGrantItem
}

async function updateGrant(grantId: string, payload: ResourceGrantPatchPayload): Promise<ResourceGrantItem> {
  const res = await axios.patch(`/api/permissions/resource-grants/${grantId}`, payload)
  return res.data?.grant as ResourceGrantItem
}

async function deleteGrant(grantId: string): Promise<void> {
  await axios.delete(`/api/permissions/resource-grants/${grantId}`)
}

async function listRoleTemplates(scopeKind?: 'node' | 'node_group'): Promise<ResourceRoleTemplateItem[]> {
  const res = await axios.get('/api/permissions/resource-role-templates', {
    params: scopeKind ? { scopeKind } : undefined,
  })
  const items = res?.data?.templates
  return Array.isArray(items) ? (items as ResourceRoleTemplateItem[]) : []
}

async function getScopeCatalog(scope?: 'node' | 'node_group'): Promise<ResourceScopeCatalogItem[]> {
  const res = await axios.get('/api/permissions/resource-scopes/catalog', {
    params: scope ? { scope } : undefined,
  })
  const items = res?.data?.items
  return Array.isArray(items) ? (items as ResourceScopeCatalogItem[]) : []
}

const resourceGrantsApi = {
  listGrants,
  createGrant,
  updateGrant,
  deleteGrant,
  listRoleTemplates,
  getScopeCatalog,
}

export default resourceGrantsApi
