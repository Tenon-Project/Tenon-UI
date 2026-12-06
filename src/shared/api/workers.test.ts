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
  ackWorkerDLQApi,
  getWorkerStatsApi,
  listWorkerDLQApi,
  retryWorkerDLQApi,
} from './workers'

describe('workers API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads worker runtime stats', async () => {
    mocks.get.mockResolvedValue({ data: { queues: [], handler_count: 0, handlers: [], dlq: { count: 0, recent: [] } } })

    await getWorkerStatsApi()

    expect(mocks.get).toHaveBeenCalledWith('/api/workers/stats/')
  })

  it('loads the dead-letter queue with a bounded limit', async () => {
    mocks.get.mockResolvedValue({ data: { list: [], maxPage: 0, currentPage: 1 } })

    await listWorkerDLQApi(2, 100)

    expect(mocks.get).toHaveBeenCalledWith('/api/workers/dlq/', { params: { page: 2, pageSize: 100 } })
  })

  it('posts retry and acknowledge actions with encoded task ids', async () => {
    mocks.post.mockResolvedValue({ data: {} })

    await retryWorkerDLQApi('task/id')
    await ackWorkerDLQApi('task/id')

    expect(mocks.post).toHaveBeenNthCalledWith(1, '/api/workers/dlq/task%2Fid/retry/')
    expect(mocks.post).toHaveBeenNthCalledWith(2, '/api/workers/dlq/task%2Fid/ack/')
  })
})
