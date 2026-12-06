import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: mocks.get,
    post: mocks.post,
  },
}))

import {
  approveMcpStepUpApi,
  checkMcpStepUpApi,
  createMcpKeyApi,
  denyMcpStepUpApi,
  getMcpKeyCallsApi,
  listMcpKeysApi,
  revokeMcpKeyApi,
  rotateMcpKeyApi
} from './mcp_keys'

/** 统一业务信封（成功态）——真实拦截器已解掉 http 层并回传 **body**，
 *  即本测试的 axios mock 应 resolve 的对象形态（模块内 unwrap 取 body.data）。 */
function envelope<T>(data: T): { status: number; message: string; data: T } {
  return { status: 1, message: '', data }
}

describe('mcp_keys API 模块', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('管理面端点（/api/api_keys/）', () => {
    it('列表：GET /api/api_keys/ 带 page/pageSize/q/status 参数并解包 items/total', async () => {
      mocks.get.mockResolvedValue(envelope({
        items: [
          { id: 'k1', name: 'n', client_id: 'mcpk_abc', key_prefix: 'sk_sm_1234', risk_max: 'write', rate_limit: 60, rate_window_seconds: 60, max_concurrent: 4, redirect_uri: 'http://127.0.0.1:8473/callback', status: 'active', is_active: true, expires_at: null, last_used_at: null, version: 1, created_at: '2026-11-14T00:00:00Z', subject_user_id: 2, subject_username: 'bob', creator_user_id: 1 }
        ],
        total: '1',
        page: '1',
        page_size: '10'
      }))

      const data = await listMcpKeysApi({ page: 1, pageSize: 10, q: 'bob', status: 'active' })

      expect(mocks.get).toHaveBeenCalledWith('/api/api_keys/', { params: { page: 1, pageSize: 10, q: 'bob', status: 'active' } })
      expect(data.total).toBe(1)
      expect(data.page).toBe(1)
      expect(data.page_size).toBe(10)
      expect(data.items).toHaveLength(1)
      expect(data.items[0]).toMatchObject({ id: 'k1', client_id: 'mcpk_abc', subject_username: 'bob', status: 'active' })
    })

    it('列表：items 缺失/非数组时回退空数组（不抛错）', async () => {
      mocks.get.mockResolvedValue(envelope({ total: 0, page: 1, page_size: 10 }))
      const data = await listMcpKeysApi({ page: 1, pageSize: 10 })
      expect(data.items).toEqual([])
      expect(data.total).toBe(0)
    })

    it('创建：POST /api/api_keys/ 原样透传 payload（含 2FA 码），解包一次性明文', async () => {
      const payload = {
        name: 'ci-agent',
        subject_user_id: 2,
        risk_max: 'danger' as const,
        code: '123456',
        rate_limit: 60,
        rate_window_seconds: 60,
        max_concurrent: 4,
        expires_at: '',
        redirect_uri: 'http://127.0.0.1:8473/callback'
      }
      mocks.post.mockResolvedValue(envelope({ key: 'sk_sm_secret', client_id: 'mcpk_abc', key_prefix: 'sk_sm_1234', id: '9a', created_at: '2026-11-14T00:00:00Z', name: 'ci-agent' }))

      const data = await createMcpKeyApi(payload)

      expect(mocks.post).toHaveBeenCalledWith('/api/api_keys/', payload)
      expect(data.key).toBe('sk_sm_secret')
      expect(data.client_id).toBe('mcpk_abc')
    })

    it('轮换：POST /api/api_keys/rotate/<id> 且 id 经 encodeURIComponent', async () => {
      mocks.post.mockResolvedValue(envelope({ key: 'sk_sm_new', client_id: 'mcpk_abc', key_prefix: 'sk_sm_9999', refresh_at: '2026-11-14T06:00:00Z' }))

      const data = await rotateMcpKeyApi('kebab-id with spaces', '654321')

      expect(mocks.post).toHaveBeenCalledWith('/api/api_keys/rotate/kebab-id%20with%20spaces', { code: '654321' })
      expect(data.key).toBe('sk_sm_new')
      expect(data.refresh_at).toBe('2026-11-14T06:00:00Z')
    })

    it('吊销：POST /api/api_keys/revoke/<id> 且 revoked 布尔归一化', async () => {
      mocks.post.mockResolvedValue(envelope({ revoked: true }))
      const data = await revokeMcpKeyApi('abc')
      expect(mocks.post).toHaveBeenCalledTimes(1)
      expect(mocks.post.mock.calls[0][0]).toBe('/api/api_keys/revoke/abc')
      expect(data.revoked).toBe(true)

      mocks.post.mockResolvedValue(envelope({}))
      const again = await revokeMcpKeyApi('abc')
      expect(again.revoked).toBe(false)
    })

    it('调用记录：GET /api/api_keys/calls/<id> 带 limit 参数；data 非数组时回退空数组', async () => {
      mocks.get.mockResolvedValue(envelope([
        { id: 'c1', tool_name: 'nodes.list', operation_id: 'ops.nodes.list', risk_level: 'read', status: 'succeeded', error_message: '', mcp_task_id: '', created_at: '2026-11-14T00:00:00Z' }
      ]))

      const rows = await getMcpKeyCallsApi('abc', 50)

      expect(mocks.get).toHaveBeenCalledWith('/api/api_keys/calls/abc', { params: { limit: 50 } })
      expect(rows).toHaveLength(1)
      expect(rows[0].tool_name).toBe('nodes.list')

      mocks.get.mockResolvedValue(envelope(null as unknown as unknown))
      expect(await getMcpKeyCallsApi('abc')).toEqual([])
    })
  })

  describe('OAuth step-up consent 端点', () => {
    it('check：GET /api/oauth/mcp/stepup/check?ticket=…（裸 JSON 或信封均解包）', async () => {
      mocks.get.mockResolvedValue(envelope({
        client_id: 'mcpk_abc', credential_id: '1', credential_name: 'ci-agent', scope_level: 'danger', has_two_factor: true, key_risk_max: 'system'
      }))

      const data = await checkMcpStepUpApi('ticket-xyz')

      expect(mocks.get).toHaveBeenCalledWith('/api/oauth/mcp/stepup/check', { params: { ticket: 'ticket-xyz' } })
      expect(data).toMatchObject({ client_id: 'mcpk_abc', scope_level: 'danger', has_two_factor: true })
    })

    it('approve：POST 报文 {ticket, code}，响应为 RFC 样式裸 JSON（无 status/data 壳）', async () => {
      // 视图层 JsonResponse 直出：无统一信封（unwrapPayload 需兼容裸 JSON）。
      const code = 'code_nonce'; const redirect = `http://127.0.0.1:8473/callback?code=${code}`
      mocks.post.mockResolvedValue({ data: { code, redirect } })

      const result = await approveMcpStepUpApi('ticket-xyz', '123456')

      expect(mocks.post).toHaveBeenCalledWith('/api/oauth/mcp/stepup/approve', { ticket: 'ticket-xyz', code: '123456' })
      expect(result.code).toBe(code)
      expect(result.redirect).toBe(redirect)
    })

    it('deny：POST 报文 {ticket}，status 缺省归一化 "denied"', async () => {
      mocks.post.mockResolvedValue({ data: { status: 'denied' } })
      const result = await denyMcpStepUpApi('ticket-xyz')
      expect(mocks.post).toHaveBeenCalledWith('/api/oauth/mcp/stepup/deny', { ticket: 'ticket-xyz' })
      expect(result.status).toBe('denied')

      mocks.post.mockResolvedValue({ data: {} })
      expect((await denyMcpStepUpApi('t2')).status).toBe('denied')
    })
  })
})
