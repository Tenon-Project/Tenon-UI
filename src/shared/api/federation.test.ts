import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({ default: http }))

import { federationApi } from './federation'

describe('federation API contracts', () => {
  beforeEach(() => vi.clearAllMocks())

  it('submits a strict idempotent execution payload', () => {
    const payload = {
      shell: 'uptime',
      base_path: '/srv',
      strategy: { batch_size: 1 },
      abort_on_failure: true,
      idempotency_key: '9131fe69-e932-4dee-8923-58539c1c64f8',
    }

    federationApi.execute('fed-1', payload)

    expect(http.post).toHaveBeenCalledWith('/api/groups/federations/fed-1/execute', payload)
  })

  it('queries a federation-bound execution result with an abort signal', () => {
    const controller = new AbortController()

    federationApi.executionStatus('fed-1', 'task-1', controller.signal)

    expect(http.get).toHaveBeenCalledWith(
      '/api/groups/federations/fed-1/executions/task-1',
      { signal: controller.signal },
    )
  })
})
