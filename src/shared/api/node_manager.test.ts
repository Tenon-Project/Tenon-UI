import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  delete: vi.fn(),
  post: vi.fn(),
  get: vi.fn(),
  downloadNodeConfigPack: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    delete: mocks.delete,
    post: mocks.post,
    get: mocks.get,
  },
}))

vi.mock('@/scripts/node/nodeConfig', () => ({
  downloadNodeConfigPack: mocks.downloadNodeConfigPack,
}))

import nodeManager, { deleteNodeApi, getSystemUserOperationApi, querySystemUsersApi } from './node_manager'

describe('node manager api', () => {
  beforeEach(() => {
    mocks.delete.mockReset()
    mocks.post.mockReset()
    mocks.get.mockReset()
    mocks.downloadNodeConfigPack.mockReset()
  })

  it('sends the delete OTP code in both params and body', async () => {
    mocks.delete.mockResolvedValue({ data: {} })

    await deleteNodeApi('node-123', '123456')

    expect(mocks.delete).toHaveBeenCalledWith('/api/nodes/node-123', {
      data: { code: '123456' },
      params: { code: '123456' },
    })
  })

  it('sends the batch import OTP code with node rows', async () => {
    mocks.post.mockResolvedValue({ data: {} })
    const rows = [['import-node', ['prod'], 'desc', null, false, null, null]] as any

    await nodeManager.save_import_node_list(rows, '654321')

    expect(mocks.post).toHaveBeenCalledWith('/api/nodes/import/save', {
      node_list: rows,
      code: '654321',
    })
  })

  it('exchanges a batch import config ticket through the dedicated endpoint', async () => {
    mocks.post.mockResolvedValue({ data: {} })

    await nodeManager.consume_import_node_config_ticket('ticket-1')

    expect(mocks.post).toHaveBeenCalledWith('/api/nodes/import/config', {
      config_ticket: 'ticket-1',
    })
  })

  it('preserves operation envelopes and cancellation signals for system user queries', async () => {
    const signal = new AbortController().signal
    const body = { status: 1, data: { operation_id: 'operation-1', status: 'sent' } }
    mocks.post.mockResolvedValue(body)
    mocks.get.mockResolvedValue(body)
    const query = { source: 'all' as const, idempotency_key: 'query-1' }

    expect(await querySystemUsersApi('node-1', query, signal)).toBe(body)
    expect(await getSystemUserOperationApi('node-1', 'operation-1', signal)).toBe(body)
    expect(mocks.post).toHaveBeenCalledWith('/api/nodes/node-1/system-users', query, { signal })
    expect(mocks.get).toHaveBeenCalledWith('/api/nodes/node-1/system-users/operations/operation-1', { signal })
  })
})
