import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: mocks,
}))

import {
  createRuntimeHostApi,
  createRuntimePoolApi,
  issueRuntimeEnrollmentApi,
  listRuntimeHostsApi,
  listRuntimePlacementTargetsApi,
  listRuntimePoolsApi,
  revokeRuntimeHostApi,
  setRuntimeHostDrainApi,
  updateRuntimeHostApi,
  updateRuntimePoolApi,
} from './workspace_runtime'

describe('workspace runtime API', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
  })

  it('uses only the registered host and pool management routes', () => {
    const host = { display_name: 'host-a' } as any
    const pool = { name: 'pool-a' } as any
    listRuntimeHostsApi()
    listRuntimePoolsApi()
    listRuntimePlacementTargetsApi()
    createRuntimeHostApi(host)
    updateRuntimeHostApi('host-id', host)
    setRuntimeHostDrainApi('host-id', true, 'maintenance window')
    issueRuntimeEnrollmentApi('host-id')
    revokeRuntimeHostApi('host-id', 'host decommissioned')
    createRuntimePoolApi(pool)
    updateRuntimePoolApi('pool-id', pool)

    expect(mocks.get.mock.calls.map(call => call[0])).toEqual([
      '/api/runtime/hosts',
      '/api/runtime/pools',
      '/api/runtime/placement-targets',
    ])
    expect(mocks.post.mock.calls.map(call => call[0])).toEqual([
      '/api/runtime/hosts/create',
      '/api/runtime/hosts/host-id/update',
      '/api/runtime/hosts/host-id/drain',
      '/api/runtime/hosts/host-id/enrollment-token',
      '/api/runtime/hosts/host-id/revoke',
      '/api/runtime/pools/create',
      '/api/runtime/pools/pool-id/update',
    ])
  })
})
