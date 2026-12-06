import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = {
  get: vi.fn(),
}

vi.mock('@/shared/api/http', () => ({
  default: http,
}))

describe('cluster task audit api contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses group task namespace instead of audit namespace', async () => {
    const { getTaskNameListApi, getTaskResultDetailApi, getTaskChildrenApi } = await import('./cluster_task_audit')

    getTaskNameListApi()
    getTaskResultDetailApi({ task_uuid: 'task-1' })
    getTaskChildrenApi('nodes', { task_uuid: 'task-1' })

    expect(http.get).toHaveBeenNthCalledWith(1, '/api/group-tasks/names')
    expect(http.get).toHaveBeenNthCalledWith(2, '/api/group-tasks/results/detail', {
      params: { task_uuid: 'task-1' },
    })
    expect(http.get).toHaveBeenNthCalledWith(3, '/api/group-tasks/nodes', {
      params: { task_uuid: 'task-1' },
    })
  })
})
