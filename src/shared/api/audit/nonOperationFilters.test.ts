import { beforeEach, describe, expect, it, vi } from 'vitest'
import accessLog from './access_log'
import systemLog from './system_log'
import fileChangeLog from './file_change_log'
import { getListApi as getUserSessionListApi } from './user_session_log'
import { getListApi as getNodeSessionListApi } from './node_session_log'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: (...args: unknown[]) => mocks.get(...args),
  },
}))

describe('non-operation audit filter requests', () => {
  beforeEach(() => {
    mocks.get.mockReset().mockResolvedValue({ status: 1, data: { list: [] } })
  })

  it('flattens filters for legacy audit log APIs', () => {
    accessLog.load_access_log(2, 50, {
      date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
      user: 'admin',
      module: 'auth',
    })
    systemLog.load_system_log(1, 20, {
      date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
      level: [2, 3],
      module: 'worker',
    })
    fileChangeLog.load_file_change_log(1, 20, {
      date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
      user: 'admin',
      action: 'delete',
    })

    expect(mocks.get).toHaveBeenNthCalledWith(1, '/api/audit/access', {
      params: expect.objectContaining({
        page: 2,
        pageSize: 50,
        'date_range[start]': '2026-06-01T00:00',
        'date_range[end]': '2026-06-02T00:00',
        user: 'admin',
        module: 'auth',
      }),
    })
    expect(mocks.get).toHaveBeenNthCalledWith(2, '/api/audit/system', {
      params: expect.objectContaining({
        'date_range[start]': '2026-06-01T00:00',
        'date_range[end]': '2026-06-02T00:00',
        level: '2,3',
        module: 'worker',
      }),
    })
    expect(mocks.get).toHaveBeenNthCalledWith(3, '/api/audit/file-changes', {
      params: expect.objectContaining({
        'date_range[start]': '2026-06-01T00:00',
        'date_range[end]': '2026-06-02T00:00',
        user: 'admin',
        action: 'delete',
      }),
    })
  })

  it('flattens filters for session audit APIs', () => {
    getUserSessionListApi({
      page: 1,
      pageSize: 20,
      date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
      user: 'admin',
      action: 0,
    })
    getNodeSessionListApi({
      page: 1,
      pageSize: 20,
      date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
      node: 'node-a',
      action: 1,
    })

    expect(mocks.get).toHaveBeenNthCalledWith(1, '/api/audit/user-sessions', {
      params: expect.objectContaining({
        page: 1,
        pageSize: 20,
        'date_range[start]': '2026-06-01T00:00',
        'date_range[end]': '2026-06-02T00:00',
        user: 'admin',
        action: 0,
      }),
    })
    expect(mocks.get).toHaveBeenNthCalledWith(2, '/api/audit/node-sessions', {
      params: expect.objectContaining({
        page: 1,
        pageSize: 20,
        'date_range[start]': '2026-06-01T00:00',
        'date_range[end]': '2026-06-02T00:00',
        node: 'node-a',
        action: 1,
      }),
    })
  })
})
