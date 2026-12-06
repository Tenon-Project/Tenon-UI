/**
 * 开放 API 凭据（MCP/外部通道）管理面 API 与 OAuth step-up consent API。
 *
 * 后端：`apps/core/api_key`。
 * - 管理面：manifest 前缀 `api/api_keys/`（权限码 `manageOpenApi`），统一
 *   信封 `{ status, message, data }`；业务失败（status=0）由拦截器 reject。
 * - OAuth AS（`api/oauth/mcp/stepup/*` 与 `/api/oauth/token`）：check 走统一
 *   信封；approve/deny/token 是 **RFC 6749 式裸 JSON**（成功 `JsonResponse`
 *   无信封、错误按错误码返回）——unwrap 对两种形态都已做防御。
 *
 * 本模块统一把响应解包为 **类型化 payload**（组件不再触碰信封/裸 JSON 形态
 * 差异）；错误抛给调用方，文案经 `getApiErrorMessage` 呈现。
 */
import axios from '@/shared/api/http'
import { apiApiKeysPath, apiMcpStepUpPath } from '@/shared/api/paths'

export type McpKeyRiskMax = 'read' | 'write' | 'danger' | 'system'
export type McpKeyStatus = 'active' | 'expired' | 'revoked'

/** 把响应（统一信封或 OAuth 裸 JSON）解包为 payload；两者形态差异在本层收口。 */
function unwrapPayload<T>(response: unknown): T {
    const body = (response ?? {}) as Record<string, unknown>
    if ('data' in body) {
        return (body.data ?? ({} as T)) as T
    }
    return body as T
}

/** 凭据列表/详情行（后端绝不输出 hash 或明文，只有 prefix/client_id）。 */
export interface McpKeyItem {
    id: string
    name: string
    client_id: string
    key_prefix: string
    risk_max: McpKeyRiskMax
    rate_limit: number
    rate_window_seconds: number
    max_concurrent: number
    redirect_uri: string
    status: McpKeyStatus
    is_active: boolean
    expires_at: string | null
    last_used_at: string | null
    version: number
    created_at: string
    subject_user_id: number | null
    subject_username: string | null
    creator_user_id: number | null
}

/** 创建/轮换成功响应：明文 key 仅此一次展示，此后只存 hash。 */
export interface McpKeySecretResponse {
    key: string
    client_id: string
    key_prefix: string
    id?: string
    created_at?: string
    name?: string
    refresh_at?: string
}

export interface McpKeyListResponse {
    items: McpKeyItem[]
    total: number
    page: number
    page_size: number
}

export interface McpKeyCreatePayload {
    name: string
    subject_user_id: number
    risk_max: McpKeyRiskMax
    code: string
    rate_limit?: number
    rate_window_seconds?: number
    max_concurrent?: number
    /** ISO 本地时间（datetime-local 输入）；留空 = 永久（非永久最长 90 天由后端强制）。 */
    expires_at?: string
    /** Step-up consent 回跳地址（客户端本地回调），2-512 字符。 */
    redirect_uri: string
}

/** 凭据最近工具调用记录（近 N 条，脱敏）。 */
export interface McpKeyCallRecord {
    id: string
    tool_name: string
    operation_id: string
    risk_level: string
    status: string
    error_message: string
    /** 脱敏结果的首段文本摘要（≤200 字符）；无文本段时为空串。 */
    result_summary: string
    /** 终态耗时（毫秒；后端按 updated_at - created_at 计算，创建沿用落库最终时间）。 */
    duration_ms: number
    mcp_task_id: string
    created_at: string
}

/* -------------------------------------------------------------------------- */
/* 管理面端点（`api/api_keys/`）                                               */
/* -------------------------------------------------------------------------- */

/** 凭据分页列表。q：名称/主体/client_id 混合搜索；status：active|expired|revoked。
 *
 * 分页查询参数用 ``pageSize``（与后端 ``PaginationQuerySerializer`` 及
 * 安全守卫 test_pagination_limits 要求的统一口径一致）。
 */
export async function listMcpKeysApi(params: {
    page?: number
    pageSize?: number
    q?: string
    status?: string
}): Promise<McpKeyListResponse> {
    const res = await axios.get(apiApiKeysPath('/'), { params })
    const payload = unwrapPayload<McpKeyListResponse & { items?: McpKeyItem[] }>(res)
    return {
        items: Array.isArray(payload.items) ? payload.items : [],
        total: Number(payload.total ?? 0),
        page: Number(payload.page ?? 1),
        page_size: Number(payload.page_size ?? 0)
    }
}

/** 创建凭据（2FA 码强制；高危档要求 subject 已绑 TOTP）。成功仅回一次明文。 */
export async function createMcpKeyApi(payload: McpKeyCreatePayload): Promise<McpKeySecretResponse> {
    const res = await axios.post(apiApiKeysPath('/'), payload)
    const data = unwrapPayload<McpKeySecretResponse>(res)
    return {
        key: String(data.key ?? ''),
        client_id: String(data.client_id ?? ''),
        key_prefix: String(data.key_prefix ?? ''),
        id: data.id,
        created_at: data.created_at,
        name: data.name,
        refresh_at: data.refresh_at
    }
}

/** 凭据详情（不返回明文/hash）。 */
export async function getMcpKeyDetailApi(keyId: string): Promise<McpKeyItem> {
    const res = await axios.get(`${apiApiKeysPath('/')}${encodeURIComponent(keyId)}`)
    return unwrapPayload<McpKeyItem>(res)
}

/** 指定凭据的最近工具调用记录（limit 1-200，默认 50）。 */
export async function getMcpKeyCallsApi(keyId: string, limit = 50): Promise<McpKeyCallRecord[]> {
    const res = await axios.get(`${apiApiKeysPath('/')}calls/${encodeURIComponent(keyId)}`, { params: { limit } })
    const payload = unwrapPayload<unknown>(res)
    return Array.isArray(payload) ? (payload as McpKeyCallRecord[]) : []
}

/** 轮换凭据（2FA 码强制；旧明文当场失效，该 client 已签发 token 全部吊销）。 */
export async function rotateMcpKeyApi(keyId: string, code: string): Promise<McpKeySecretResponse> {
    const res = await axios.post(`${apiApiKeysPath('/')}rotate/${encodeURIComponent(keyId)}`, { code })
    const data = unwrapPayload<McpKeySecretResponse>(res)
    return {
        key: String(data.key ?? ''),
        client_id: String(data.client_id ?? ''),
        key_prefix: String(data.key_prefix ?? ''),
        refresh_at: data.refresh_at
    }
}

/** 吊销凭据（不可恢复，幂等；立即失效全部 token 与 step-up 授权）。 */
export async function revokeMcpKeyApi(keyId: string): Promise<{ revoked: boolean }> {
    const res = await axios.post(`${apiApiKeysPath('/')}revoke/${encodeURIComponent(keyId)}`)
    const data = unwrapPayload<{ revoked?: boolean }>(res)
    return { revoked: Boolean(data.revoked) }
}

/* -------------------------------------------------------------------------- */
/* OAuth step-up consent（登录态；仅凭据 subject 本人可发起/批准）             */
/* -------------------------------------------------------------------------- */

/** consent 页载荷：check 只校验不消费票据（登录重定向可多次调用）。 */
export interface McpStepUpCheckPayload {
    client_id: string
    credential_id: string
    credential_name: string
    scope_level: string
    has_two_factor: boolean
    key_risk_max: string
}

/** 校验 consent 票据并取展示载荷（当前身份必须是凭据 subject，否则 403）。 */
export async function checkMcpStepUpApi(ticket: string): Promise<McpStepUpCheckPayload> {
    const res = await axios.get(apiMcpStepUpPath('/check'), { params: { ticket } })
    return unwrapPayload<McpStepUpCheckPayload>(res)
}

/** TOTP 批准结果：一次性 authorization_code + 302 回跳目标 URL。 */
export interface McpStepUpApproveResult {
    code: string
    redirect: string
}

/** TOTP 批准：消费票据、签发 authorization_code，浏览器随后重定向到 redirect。 */
export async function approveMcpStepUpApi(ticket: string, code: string): Promise<McpStepUpApproveResult> {
    const res = await axios.post(apiMcpStepUpPath('/approve'), { ticket, code })
    const data = unwrapPayload<Record<string, unknown>>(res)
    return {
        code: String(data.code ?? ''),
        redirect: String(data.redirect ?? '')
    }
}

/** 拒绝并作废票据（票据一次性，拒绝即终态）。 */
export async function denyMcpStepUpApi(ticket: string): Promise<{ status: string }> {
    const res = await axios.post(apiMcpStepUpPath('/deny'), { ticket })
    const data = unwrapPayload<Record<string, unknown>>(res)
    return { status: String(data.status ?? 'denied') }
}
