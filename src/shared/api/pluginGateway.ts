/**
 * 插件注册式网关转发管理面与一次性访问票据 API 客户端。
 *
 * 严格遵循前端边界约束：
 * - 通过共享 HTTP 客户端 `@/shared/api/http` 发起请求；
 * - 统一通过 `apiPluginsPath` 构建插件网关端点路径，不硬编码前缀字符串；
 * - 纯数据与传输模块，不引入任何 UI / Toast / Dialog / Vuetify 组件。
 */
import http from '@/shared/api/http'
import { apiPluginsPath } from '@/shared/api/paths'

export type GatewayOutageMode = 'deny' | 'grace' | 'until_expiry'
export type GatewayEntryKind = 'path' | 'subdomain' | 'custom'
export type GatewayTransportKind = 'direct' | 'node'
export type GatewayProofKind = 'managed' | 'grant'
export type GatewayRouteState = 'pending' | 'active' | 'failed' | 'revoked' | 'expired'

export interface GatewayEntryRule {
  kind: GatewayEntryKind
  binding: string
  host?: string
  zone?: string
  label?: string
  prefix?: string
  trusted_same_origin?: boolean
  tls_binding?: string
  min_ttl_seconds?: number
  max_ttl_seconds?: number
}

export interface GatewayTargetRule {
  binding: string
  transport: GatewayTransportKind
  proof_kind: GatewayProofKind
  scheme?: 'http' | 'https' | 'ws' | 'wss'
  node_scope?: string[]
  allowed_cidrs?: string[]
  ports?: Array<number | string>
  allowed_hosts?: string[]
  static_host?: string
  static_port?: number
  static_node_uuid?: string
}

export interface GatewayPolicyItem {
  id: string
  owner_plugin_id: string
  service: string
  version: number
  entry_rules: GatewayEntryRule[]
  target_rules: GatewayTargetRule[]
  allow_public: boolean
  outage_mode: GatewayOutageMode
  grace_seconds: number | null
  enabled: boolean
  approval_ref: string | null
  created_at: string
  updated_at: string
}

export interface GatewayReplicaAck {
  gateway_id: string
  boot_id?: string
  applied_revision: number
  acked_at_ms?: number
  errors?: string[]
}

export interface GatewayRouteEndpointSummary {
  id: string
  binding_name: string
  transport: GatewayTransportKind
  proof_kind: GatewayProofKind
  node_uuid: string | null
  instance_id: string
  generation: number
  scheme: string
  target_host: string
  target_port: number
  readiness_state: string
  revoked_at: string | null
}

export interface GatewayRouteItem {
  id: string
  policy_id: string
  policy_version: number
  owner_plugin_id: string
  service: string
  resource_id: string
  host_ascii: string
  tls_binding: string
  path_prefix: string
  url: string
  accessible: boolean
  access: 'public' | 'login' | 'permission' | 'resource'
  protocols: string[]
  version: number
  lease_id: string | null
  expires_at: string | null
  state: GatewayRouteState
  availability: string
  revision: number
  applied_replicas: number
  required_replicas: number
  replicas: GatewayReplicaAck[]
  last_sync_at: string | null
  outage_mode: GatewayOutageMode
  grace_seconds: number | null
  remaining_outage_seconds: number | null
  endpoint: GatewayRouteEndpointSummary
  error_code: string | null
  created_at: string
  updated_at: string
}

export interface PaginatedPolicies {
  items: GatewayPolicyItem[]
  total: number
  page: number
  page_size: number
}

export interface PaginatedRoutes {
  items: GatewayRouteItem[]
  total: number
  page: number
  page_size: number
  head_revision: number
}

export interface PolicyFilterParams {
  plugin?: string
  service?: string
  enabled?: boolean | ''
  page?: number
  page_size?: number
}

export interface PolicyCreatePayload {
  owner_plugin_id: string
  service: string
  entry_rules: GatewayEntryRule[]
  target_rules: GatewayTargetRule[]
  allow_public: boolean
  outage_mode: GatewayOutageMode
  grace_seconds: number | null
  enabled: boolean
  idempotency_key: string
}

export interface PolicyPatchPayload {
  expected_version: number
  entry_rules?: GatewayEntryRule[]
  target_rules?: GatewayTargetRule[]
  allow_public?: boolean
  outage_mode?: GatewayOutageMode
  grace_seconds?: number | null
  enabled?: boolean
  idempotency_key: string
}

export interface RouteFilterParams {
  plugin?: string
  node?: string
  state?: GatewayRouteState | ''
  host?: string
  search?: string
  page?: number
  page_size?: number
  ordering?: 'updated_at' | '-updated_at' | 'expires_at' | '-expires_at' | 'service' | '-service'
}

export interface RouteRevokePayload {
  expected_version: number
  reason: string
  idempotency_key: string
}

export interface IssuedGatewayTicket {
  ticket: string
  exchange_url: string
  expires_at: string
}

export interface ApiEnvelope<T> {
  status: number
  code?: string
  error_code?: string
  message?: string
  request_id?: string
  data: T
}

function cleanQueryParams(raw: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const [key, val] of Object.entries(raw)) {
    if (val === undefined || val === null || val === '') continue
    if (typeof val === 'string') {
      const trimmed = val.trim()
      if (trimmed !== '') out[key] = trimmed
    } else if (typeof val === 'number' || typeof val === 'boolean') {
      out[key] = val
    }
  }
  return out
}

function guardHeaders(receiptToken?: string): Record<string, string> {
  return receiptToken ? { 'X-Guard-Receipt': receiptToken } : {}
}

/** 校验服务端返回的兑换 URL 必须是合法的 HTTP(S) 保留兑换端点 `/_gateway/exchange`。 */
export function isSafeGatewayExchangeUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false
  try {
    const parsed = new URL(rawUrl.trim())
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return false
    return parsed.pathname === '/_gateway/exchange' || parsed.pathname.endsWith('/_gateway/exchange')
  } catch {
    return false
  }
}

export function listPolicies(
  params: PolicyFilterParams = {},
  signal?: AbortSignal,
): Promise<ApiEnvelope<PaginatedPolicies>> {
  return http.get(apiPluginsPath('/gateway/policies'), {
    params: cleanQueryParams(params as Record<string, unknown>),
    signal,
  })
}

export function getPolicy(
  policyId: string,
  signal?: AbortSignal,
): Promise<ApiEnvelope<GatewayPolicyItem>> {
  return http.get(apiPluginsPath(`/gateway/policies/${encodeURIComponent(policyId)}`), {
    signal,
  })
}

export function createPolicy(
  payload: PolicyCreatePayload,
  guardReceiptToken?: string,
): Promise<ApiEnvelope<GatewayPolicyItem>> {
  return http.post(apiPluginsPath('/gateway/policies'), payload, {
    headers: guardHeaders(guardReceiptToken),
    suppressErrorToast: true,
  } as Record<string, unknown>)
}

export function patchPolicy(
  policyId: string,
  payload: PolicyPatchPayload,
  guardReceiptToken?: string,
): Promise<ApiEnvelope<GatewayPolicyItem>> {
  return http.patch(apiPluginsPath(`/gateway/policies/${encodeURIComponent(policyId)}`), payload, {
    headers: guardHeaders(guardReceiptToken),
    suppressErrorToast: true,
  } as Record<string, unknown>)
}

export function listRoutes(
  params: RouteFilterParams = {},
  signal?: AbortSignal,
): Promise<ApiEnvelope<PaginatedRoutes>> {
  return http.get(apiPluginsPath('/gateway/routes'), {
    params: cleanQueryParams(params as Record<string, unknown>),
    signal,
  })
}

export function getRoute(
  routeId: string,
  signal?: AbortSignal,
): Promise<ApiEnvelope<GatewayRouteItem>> {
  return http.get(apiPluginsPath(`/gateway/routes/${encodeURIComponent(routeId)}`), {
    signal,
  })
}

export function revokeRoute(
  routeId: string,
  payload: RouteRevokePayload,
  guardReceiptToken?: string,
): Promise<ApiEnvelope<GatewayRouteItem>> {
  return http.post(apiPluginsPath(`/gateway/routes/${encodeURIComponent(routeId)}/revoke`), payload, {
    headers: guardHeaders(guardReceiptToken),
    suppressErrorToast: true,
  } as Record<string, unknown>)
}

export function issueTicket(
  intentId: string,
  routeId?: string,
): Promise<ApiEnvelope<IssuedGatewayTicket>> {
  const endpoint = routeId
    ? apiPluginsPath(`/gateway/routes/${encodeURIComponent(routeId)}/ticket`)
    : apiPluginsPath('/gateway/ticket')
  return http.post(
    endpoint,
    { intent_id: intentId.trim() },
    { suppressErrorToast: true } as Record<string, unknown>,
  )
}
