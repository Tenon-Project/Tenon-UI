import type { AxiosRequestConfig } from 'axios'
import http from '@/shared/api/http'
import type {AgentWorkflow} from '@/views/agent/types/workflow'
import type {ConfigScope,SubagentProfile,SubagentProfileData,SubagentOptions,InstructionDocument} from '@/views/agent/types/configuration'
import type {
  AgentApiClient,
  AgentArtifactDetail,
  AgentCreateSessionPayload,
  AgentListResponse,
  AgentMessageDto,
  AgentModelListResponse,
  AgentSearchResponse,
  AgentToolCardCatalogResponse,
  WorkspaceFile,
  AgentToolActionPayload,
  AgentToolActionResult,
} from '../types/api.ts'
import type { AgentSession } from '../types/session.ts'

function cleanBase(base: string) {
  return String(base || '').replace(/\/$/, '')
}

function newIdempotencyKey(operation: string) {
  const nonce = globalThis.crypto?.randomUUID?.()
  if (!nonce) throw new Error('当前浏览器不支持安全幂等键生成')
  return `agent-core:${operation}:${nonce}`
}

/**
 * 解包宿主 API 统一响应信封 `{ code, msg, data }`。
 *
 * 宿主 axios 的 `res.data` 是完整信封，业务载荷在 `data` 下。
 *
 * @param payload 响应体。
 * @returns 业务载荷。
 */
function unwrapEnvelope<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return ((payload as { data?: unknown }).data ?? {}) as T
  }
  return (payload ?? {}) as T
}

/**
 * 发起 JSON 请求并返回解包后的业务载荷。
 *
 * @param apiBase 接口前缀。
 * @param path 相对路径。
 * @param options axios 请求配置（`method` / `data` / `params` 等）。
 * @returns 业务载荷。
 */
async function requestJson<T>(
  apiBase: string,
  path: string,
  options: AxiosRequestConfig = {},
): Promise<T> {
  const response = await http.request<unknown>({
    ...options,
    url: `${cleanBase(apiBase)}${path}`,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    },
  })
  return unwrapEnvelope<T>(response.data)
}

export function createAgentApiClient(apiBase: string): AgentApiClient {
  return {
    listSessions(options={}) {
      return requestJson<AgentListResponse<AgentSession>>(apiBase, '/sessions', {
        params: { state:options.state || 'all',currentPage:options.page || 1,pageSize:options.pageSize || 50 },
      })
    },
    sessionAction(sessionId,request) {
      return requestJson(apiBase,`/sessions/${encodeURIComponent(sessionId)}/actions`,{method:'POST',data:request})
    },
    listSessionShares(sessionId) {return requestJson(apiBase,`/sessions/${encodeURIComponent(sessionId)}/shares`)},
    createSessionShare(sessionId,request) {return requestJson(apiBase,`/sessions/${encodeURIComponent(sessionId)}/shares`,{method:'POST',data:request})},
    async revokeSessionShare(shareId) {await requestJson(apiBase,`/shares/${encodeURIComponent(shareId)}/revoke`,{method:'POST',data:{}})},
    readSessionShare(shareId,token,afterSeq=0) {return requestJson(apiBase,`/shared/${encodeURIComponent(shareId)}`,{params:{after_seq:afterSeq,limit:50},headers:{'X-Agent-Share-Token':token}})},
    /** 跨会话搜索：标题匹配 + 消息内容命中片段，结果有界。 */
    getSession(sessionId: string) {
      return requestJson<AgentSession>(apiBase, `/sessions/${encodeURIComponent(sessionId)}`)
    },
    searchSessions(query: string, limit = 20) {
      return requestJson<AgentSearchResponse>(apiBase, '/search', {
        params: { q: query, limit },
      })
    },
    steerChild(sessionId,data) {
      return requestJson<{subagent_id:number;seq:number}>(
        apiBase,`/sessions/${encodeURIComponent(sessionId)}/workflow`,{method:'POST',data},
      )
    },
    steerRun(sessionId,data) {
      return requestJson<{message_id:string;seq:number;run_id:string;content:string;created_at:string}>(
        apiBase,`/sessions/${encodeURIComponent(sessionId)}/workflow`,{method:'POST',data},
      )
    },
    getWorkflow(sessionId:string) {
      return requestJson<AgentWorkflow>(apiBase,`/sessions/${encodeURIComponent(sessionId)}/workflow`)
    },
    listTools(sessionId?:string,purpose?:'configuration') {
      return requestJson<AgentListResponse<{name:string;description:string;category:string;risk_level:string;source_plugin_id:string}>>(apiBase,'/tools',{params:{...(sessionId ? {session_id:sessionId} : {}),...(purpose ? {purpose} : {})}})
    },
    listSubagentProfiles() {return requestJson<{list:SubagentProfile[];can_manage_system:boolean}>(apiBase,'/subagent-profiles')},
    subagentProfileOptions() {return requestJson<SubagentOptions>(apiBase,'/subagent-profiles/options')},
    createSubagentProfile(data:SubagentProfileData & {client_request_id:string}) {return requestJson<SubagentProfile>(apiBase,'/subagent-profiles',{method:'POST',data})},
    updateSubagentProfile(id:string,data:SubagentProfileData & {expected_version:number}) {return requestJson<SubagentProfile>(apiBase,`/subagent-profiles/${encodeURIComponent(id)}`,{method:'PUT',data})},
    async deleteSubagentProfile(id:string,version:number) {await requestJson(apiBase,`/subagent-profiles/${encodeURIComponent(id)}`,{method:'DELETE',data:{expected_version:version}})},
    readInstructions(scope:ConfigScope) {return requestJson<InstructionDocument>(apiBase,`/instructions/${scope}`)},
    writeInstructions(scope:ConfigScope,content:string,version:number) {return requestJson<InstructionDocument>(apiBase,`/instructions/${scope}`,{method:'PUT',data:{content,expected_version:version}})},
    createSession(payload: AgentCreateSessionPayload) {
      return requestJson<AgentSession>(apiBase, '/sessions', {
        method: 'POST',
        data: {
          ...payload,
          idempotency_key: newIdempotencyKey('session-create'),
        },
      })
    },
    async deleteSession(session: AgentSession) {
      if (!Number.isSafeInteger(session.version) || (session.version as number) < 1) {
        throw new Error('会话版本缺失，无法安全删除')
      }
      await requestJson<Record<string, unknown>>(apiBase, `/sessions/${encodeURIComponent(session.id)}`, {
        method: 'DELETE',
        data: {
          expected_version: session.version,
          idempotency_key: newIdempotencyKey('session-delete'),
        },
      })
    },
    listMessages(sessionId: string, options: { limit?: number; beforeSeq?: number } = {}) {
      const params: Record<string, number> = {}
      if (options.limit) params.limit = options.limit
      if (Number.isFinite(options.beforeSeq)) params.before_seq = options.beforeSeq as number
      return requestJson<AgentListResponse<AgentMessageDto>>(
        apiBase,
        `/sessions/${encodeURIComponent(sessionId)}/messages`,
        { params },
      )
    },
    runToolAction(payload: AgentToolActionPayload) {
      return requestJson<AgentToolActionResult>(apiBase, '/tool-actions', {
        method: 'POST',
        data: payload,
      })
    },
    listWorkspace(sessionId: string) {
      return requestJson<{ list: WorkspaceFile[]; total_bytes: number }>(
        apiBase, `/sessions/${encodeURIComponent(sessionId)}/workspace`,
      )
    },
    fetchArtifact(artifactId: string) {
      return requestJson<AgentArtifactDetail>(
        apiBase, `/artifacts/${encodeURIComponent(artifactId)}`,
      )
    },
    async deleteWorkspaceFile(artifactId: string, expectedVersion: number) {
      await requestJson<Record<string, unknown>>(apiBase, `/artifacts/${encodeURIComponent(artifactId)}`, {
        method: 'DELETE',
        data: { expected_version: expectedVersion },
      })
    },
    clearWorkspace(sessionId: string) {
      return requestJson<{ deleted: string[]; failed: string[] }>(
        apiBase, `/sessions/${encodeURIComponent(sessionId)}/workspace`,
        { method: 'DELETE' },
      )
    },
    listModels() {
      return requestJson<AgentModelListResponse>(apiBase, '/models')
    },
    /**
     * 读取工具卡元数据，供输入框 `@` 提及列出可用工具名。
     *
     * 卡片按优先级倒序返回；同一工具可能出现在多张卡里（例如 reboot_node
     * 既有审批卡又有结果卡），去重由调用方负责——这里保持后端原样，
     * 不替上层决定"哪个更该显示"。
     */
    listToolCards() {
      return requestJson<AgentToolCardCatalogResponse>(apiBase, '/tool-cards')
    },
    updateSessionProvider(sessionId: string, providerKey: string, expectedVersion?: number) {
      const data: Record<string, unknown> = { provider_key: providerKey }
      if (Number.isSafeInteger(expectedVersion) && (expectedVersion as number) > 0) {
        data.expected_version = expectedVersion
      }
      return requestJson<AgentSession>(apiBase, `/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'PATCH',
        data,
      })
    },
    updateSessionPermissionMode(sessionId, permissionMode, expectedVersion) {
      return requestJson<AgentSession>(apiBase, `/sessions/${encodeURIComponent(sessionId)}`, {method:'PATCH',data:{permission_mode:permissionMode,expected_version:expectedVersion}})
    },
  }
}
