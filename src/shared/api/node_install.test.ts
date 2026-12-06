import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: mocks.get,
    post: mocks.post,
    delete: mocks.delete,
  },
}))

import {
  cancelNodeInstallApi,
  deleteNodeInstallCredentialApi,
  getNodeInstallCredentialApi,
  getNodeInstallTaskApi,
  listNodeInstallTasksApi,
  startNodeInstallApi,
} from './node_install'

describe('node install api', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.delete.mockReset()
  })

  it('builds the node install endpoints and payloads', async () => {
    mocks.post.mockResolvedValue({ data: {} })
    mocks.get.mockResolvedValue({ data: {} })
    mocks.delete.mockResolvedValue({ data: {} })

    await startNodeInstallApi('node-123', { action: 'install', code: '123456' })
    expect(mocks.post).toHaveBeenCalledWith('/api/nodes/node-123/install', { action: 'install', code: '123456' })

    await cancelNodeInstallApi('node-123', 'task-1')
    expect(mocks.post).toHaveBeenCalledWith('/api/nodes/node-123/install/cancel', { task_id: 'task-1' })

    await listNodeInstallTasksApi('node-123', { page: 2, pageSize: 10 })
    expect(mocks.get).toHaveBeenCalledWith('/api/nodes/node-123/install/tasks', { params: { page: 2, pageSize: 10 } })

    await getNodeInstallTaskApi('node-123', 'task-1')
    expect(mocks.get).toHaveBeenCalledWith('/api/nodes/node-123/install/tasks/task-1')

    await getNodeInstallCredentialApi('node-123')
    expect(mocks.get).toHaveBeenCalledWith('/api/nodes/node-123/install/credential')

    await deleteNodeInstallCredentialApi('node-123', '123456')
    expect(mocks.delete).toHaveBeenCalledWith('/api/nodes/node-123/install/credential', {
      data: { code: '123456' },
    })
  })
})
