import { afterEach, expect, it, vi } from 'vitest'
import { enablePluginApi } from './plugins'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/shared/api/http', () => ({ default: http }))

afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

it('等待后台启用并把依赖的补充审批交回原流程', async () => {
  vi.useFakeTimers()
  const pending = { status: 1, data: { pending: true, task_id: 'task-a' } }
  const approval = { status: 0, code: 'PLUGIN_PERMISSION_APPROVAL_REQUIRED', data: { plugin_id: 'dependency' } }
  http.post.mockResolvedValue(pending)
  http.get.mockResolvedValueOnce(pending).mockResolvedValueOnce(approval)
  const result = enablePluginApi('sample', false, true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(await result).toEqual(approval)
  expect(http.post).toHaveBeenCalledWith('/api/plugins/sample/enable', {
    confirm_sandbox_disable: false, enable_dependencies: true,
  }, { headers: { Prefer: 'respond-async' } })
  expect(http.get).toHaveBeenCalledTimes(2)
  expect(http.get).toHaveBeenCalledWith('/api/plugins/sample/enable/task-a', expect.objectContaining({ signal: expect.anything() }))
  expect(vi.getTimerCount()).toBe(0)
})
