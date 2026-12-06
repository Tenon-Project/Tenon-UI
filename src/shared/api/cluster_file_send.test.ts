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

vi.mock('@/shared/auth/tokenStorage', () => ({
  tokenStorage: {
    getAccess: vi.fn(() => 'access-token'),
  },
}))

import clusterFileSendApi from './cluster_file_send'

describe('cluster file send api', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
  })

  it('creates file distribution tasks through the V2 bundle-backed route', async () => {
    mocks.post.mockResolvedValue({ data: {} })

    await clusterFileSendApi.create_file_send_task('group-1', '/tmp/deploy/receive', [
      { file_name: 'a.txt', hash: 'a'.repeat(64), size: 12 },
    ])

    expect(mocks.post).toHaveBeenCalledWith('/api/files/tasks-v2', {
      group_id: 'group-1',
      receive_directory: '/tmp/deploy/receive',
      files: [
        {
          file_name: 'a.txt',
          rel_path: 'a.txt',
          hash: 'a'.repeat(64),
          size: 12,
          mode: '0644',
        },
      ],
    })
  })

  it('uses V2 task routes by default while keeping the V1 retry compatibility method', async () => {
    mocks.post.mockResolvedValue({ data: {} })
    mocks.get.mockResolvedValue({ data: {} })

    await clusterFileSendApi.get_file_send_task_list(2, 10)
    expect(mocks.get).toHaveBeenCalledWith('/api/files/tasks-v2', {
      params: { page: 2, pageSize: 10 },
    })

    await clusterFileSendApi.retry_failed('task-1')
    expect(mocks.post).toHaveBeenCalledWith('/api/files/tasks-v2/task-1/retry-failed')

    await clusterFileSendApi.retry_failed_v1('task-1')
    expect(mocks.post).toHaveBeenCalledWith('/api/files/tasks/task-1/retry-failed')
  })
})
