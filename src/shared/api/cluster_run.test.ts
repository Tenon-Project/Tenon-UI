import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = {
  get: vi.fn(),
  post: vi.fn(),
}

vi.mock('@/shared/api/http', () => ({
  default: http,
}))

vi.mock('file-saver', () => ({
  saveAs: vi.fn(),
}))

describe('cluster run api contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('posts command creation payload and preserves the returned task locator', async () => {
    http.post.mockResolvedValue({
      data: { task_uuid: 'task-1', uuid: 'task-1' },
    })
    const { createApi } = await import('./cluster_run')
    const payload = {
      node_group: 7,
      base_path: '/tmp',
      shell: 'echo ok',
      strategy: { batch_size: 2 },
    }

    const response = await createApi(payload)

    expect(http.post).toHaveBeenCalledWith('/api/execute/', payload)
    expect(response.data).toEqual({ task_uuid: 'task-1', uuid: 'task-1' })
  })

  it('posts retry-failed with Guard receipt and async headers', async () => {
    const { retryFailedApi } = await import('./cluster_run')

    retryFailedApi('task-1')
    retryFailedApi('task-1', 'receipt-token')
    retryFailedApi('task-1', '', true)

    expect(http.post).toHaveBeenNthCalledWith(
      1,
      '/api/execute/task-1/retry-failed',
      undefined,
      { headers: {} },
    )
    expect(http.post).toHaveBeenNthCalledWith(
      2,
      '/api/execute/task-1/retry-failed',
      undefined,
      { headers: { 'X-Guard-Receipt': 'receipt-token' } },
    )
    expect(http.post).toHaveBeenNthCalledWith(
      3,
      '/api/execute/task-1/retry-failed',
      undefined,
      { headers: { 'X-Guard-Async': '1' } },
    )
  })

  it('posts abort to the backend route without trailing slash', async () => {
    const { abortExecutionApi } = await import('./cluster_run')

    abortExecutionApi('task-1', 'stop now')

    expect(http.post).toHaveBeenCalledWith('/api/execute/task-1/abort', { reason: 'stop now' })
  })

  it('passes abort signals through progress and result polling requests', async () => {
    const { getNodeResultListByUUIDApi, getProgressApi } = await import('./cluster_run')
    const controller = new AbortController()

    getProgressApi('task/encoded', controller.signal)
    getNodeResultListByUUIDApi('task/encoded', controller.signal)

    expect(http.get).toHaveBeenNthCalledWith(
      1,
      '/api/execute/task%2Fencoded/progress',
      { signal: controller.signal },
    )
    expect(http.get).toHaveBeenNthCalledWith(
      2,
      '/api/execute/task%2Fencoded/results',
      { signal: controller.signal },
    )
  })
})
