/**
 * Agent 配置面 API 层。
 *
 * 覆盖点是**契约而非实现**：
 * - 请求用宿主 axios 的原生语义（`params` / `data`），不再有多余适配层
 * - 成功时只返回业务载荷（解掉 `{code, msg, data}` 信封）
 * - 失败时抛出后端给的可读消息，而不是包装成「HTTP 200 但空数据」
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  request: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({ default: httpMock }))

const {
  createAgentProvider,
  deleteAgentProvider,
  deleteAgentSkill,
  fetchActivityDetail,
  fetchUsageSummary,
  listActivities,
  listAgentAuditDetails,
  listAgentAuditSessions,
  listAgentMcpServers,
  listAgentProviders,
  listAgentSkills,
  listSessionRequests,
  saveAgentMcpServer,
  saveAgentSkill,
  testAgentProvider,
  updateAgentProvider,
} = await import('@/views/agent/services/agentConfigApi')

const API = '/api/agent'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('agentConfigApi', () => {
  it('列表接口解包信封并返回 list', async () => {
    httpMock.get.mockResolvedValue({ data: { code: 0, data: { list: [{ id: 'a' }] } } })

    await expect(listAgentProviders(API, '失败')).resolves.toEqual([{ id: 'a' }])
    expect(httpMock.get).toHaveBeenCalledWith(`${API}/providers`)
  })

  it('list 缺失时返回空数组而不是 undefined', async () => {
    httpMock.get.mockResolvedValue({ data: { code: 0, data: {} } })

    await expect(listAgentSkills(API, 'user', '失败')).resolves.toEqual([])
    expect(httpMock.get).toHaveBeenCalledWith(`${API}/skills/manage`, { params: { scope: 'user' } })
  })

  it('业务失败抛后端消息', async () => {
    httpMock.get.mockResolvedValue({ data: { code: 4001, msg: '供应商不存在' } })

    await expect(listAgentProviders(API, '供应商加载失败')).rejects.toThrow('供应商不存在')
  })

  it('业务失败且无消息时用调用方兜底文案', async () => {
    httpMock.get.mockResolvedValue({ data: { code: 5000, data: null } })

    await expect(listAgentMcpServers(API, 'global', '外部工具加载失败')).rejects.toThrow('外部工具加载失败')
  })

  it('新建供应商走 POST 且请求体原样透传', async () => {
    httpMock.post.mockResolvedValue({ data: { code: 0, data: { id: 'p1' } } })
    const payload = { provider_key: 'openai', idempotency_key: 'k1' }

    await createAgentProvider(API, payload, '保存失败')

    expect(httpMock.post).toHaveBeenCalledWith(`${API}/providers`, payload)
  })

  it('更新供应商走 PUT 且带 expected_version', async () => {
    httpMock.put.mockResolvedValue({ data: { code: 0, data: {} } })

    await updateAgentProvider(API, 'p1', { expected_version: 3 }, '保存失败')

    expect(httpMock.put).toHaveBeenCalledWith(`${API}/providers/p1`, { expected_version: 3 })
  })

  it('删除供应商把乐观锁版本放进请求体', async () => {
    httpMock.delete.mockResolvedValue({ data: { code: 0, data: {} } })

    await deleteAgentProvider(API, 'p1', 7, '删除失败')

    expect(httpMock.delete).toHaveBeenCalledWith(`${API}/providers/p1`, { data: { expected_version: 7 } })
  })

  it('测试连通性走 POST', async () => {
    httpMock.post.mockResolvedValue({ data: { code: 0, data: { ok: true } } })

    await testAgentProvider(API, 'p1', '测试失败')

    expect(httpMock.post).toHaveBeenCalledWith(`${API}/providers/p1/test`)
  })

  it('新建 Skill 走 POST，编辑走 PUT', async () => {
    httpMock.post.mockResolvedValue({ data: { code: 0, data: {} } })
    httpMock.put.mockResolvedValue({ data: { code: 0, data: {} } })

    await saveAgentSkill(API, null, { skill_key: 'k' }, '保存失败')
    await saveAgentSkill(API, 12, { skill_key: 'k' }, '保存失败')

    expect(httpMock.post).toHaveBeenCalledWith(`${API}/skills/manage`, { skill_key: 'k' })
    expect(httpMock.put).toHaveBeenCalledWith(`${API}/skills/manage/12`, { skill_key: 'k' })
  })

  it('删除 Skill 走 DELETE 并带乐观锁版本', async () => {
    httpMock.delete.mockResolvedValue({ data: { code: 0, data: {} } })

    await deleteAgentSkill(API, 12, 3, '删除失败')

    // 后端 AgentSkillUpdateSerializer.expected_version 必填，缺了直接 400。
    expect(httpMock.delete).toHaveBeenCalledWith(`${API}/skills/manage/12`, {
      data: { expected_version: 3 },
    })
  })

  it('MCP 保存区分新建与编辑', async () => {
    httpMock.post.mockResolvedValue({ data: { code: 0, data: {} } })
    httpMock.put.mockResolvedValue({ data: { code: 0, data: {} } })

    await saveAgentMcpServer(API, null, { server_key: 's' }, '保存失败')
    await saveAgentMcpServer(API, 3, { server_key: 's' }, '保存失败')

    expect(httpMock.post).toHaveBeenCalledWith(`${API}/mcp/servers`, { server_key: 's' })
    expect(httpMock.put).toHaveBeenCalledWith(`${API}/mcp/servers/3`, { server_key: 's' })
  })

  it('审计明细对会话 ID 做 URL 编码', async () => {
    httpMock.get.mockResolvedValue({ data: { code: 0, data: { list: [] } } })

    await listAgentAuditDetails(API, 'a/b c', '加载失败')

    expect(httpMock.get).toHaveBeenCalledWith(`${API}/sessions/a%2Fb%20c/audits`)
  })

  it('审计会话列表解包', async () => {
    httpMock.get.mockResolvedValue({ data: { code: 0, data: { list: [{ id: 's1' }] } } })

    await expect(listAgentAuditSessions(API, '加载失败')).resolves.toEqual([{ id: 's1' }])
    expect(httpMock.get).toHaveBeenCalledWith(`${API}/audits`)
  })

  it('apiBase 末尾斜杠不会造成双斜杠', async () => {
    httpMock.get.mockResolvedValue({ data: { code: 0, data: { list: [] } } })

    await listAgentProviders(`${API}/`, '失败')

    expect(httpMock.get).toHaveBeenCalledWith(`${API}/providers`)
  })

  it('LLM 请求明细筛选参数过滤空值并规范化分页', async () => {
    httpMock.get.mockResolvedValue({
      data: {
        code: 0,
        data: { list: [{ id: '11' }], maxPage: 3, currentPage: 2, total: 45 },
      },
    })

    const res = await listActivities(
      API,
      { search: ' qwen ', status: 'success', audit_only: true, currentPage: 2, pageSize: 20 },
      '加载失败',
    )

    expect(res).toEqual({
      list: [{ id: '11' }],
      maxPage: 3,
      currentPage: 2,
      total: 45,
    })
    expect(httpMock.get).toHaveBeenCalledWith(`${API}/usage/activities`, {
      params: {
        currentPage: 2,
        pageSize: 20,
        status: 'success',
        search: 'qwen',
        audit_only: true,
      },
    })
  })

  it('近 N 天汇总与详情端点正确解包并编码 activityId', async () => {
    httpMock.get
      .mockResolvedValueOnce({
        data: {
          code: 0,
          data: { requests: 12, input_tokens: 1000, output_tokens: 400, cached_tokens: 200 },
        },
      })
      .mockResolvedValueOnce({
        data: {
          code: 0,
          data: { activity: { id: 'a/1' }, request_body_status: 'placeholder', events: [] },
        },
      })
      .mockResolvedValueOnce({
        data: { code: 0, data: { list: [{ id: '99' }] } },
      })

    const summary = await fetchUsageSummary(API, 7, '汇总加载失败')
    expect(summary.requests).toBe(12)
    expect(summary.stored_bytes).toBe(0)
    expect(httpMock.get).toHaveBeenNthCalledWith(1, `${API}/usage/summary`, { params: { days: 7 } })

    const detail = await fetchActivityDetail(API, 'a/1', '详情加载失败')
    expect(detail.request_body_status).toBe('placeholder')
    expect(httpMock.get).toHaveBeenNthCalledWith(2, `${API}/usage/activities/a%2F1`)

    const sessionReqs = await listSessionRequests(API, '42', '失败')
    expect(sessionReqs).toEqual([{ id: '99' }])
    expect(httpMock.get).toHaveBeenNthCalledWith(3, `${API}/usage/activities`, {
      params: { currentPage: 1, pageSize: 100, session_id: '42' },
    })
  })
})