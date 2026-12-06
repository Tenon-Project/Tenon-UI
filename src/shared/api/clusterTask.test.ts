import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SaveClusterTaskPayload } from '@/types/cluster'

const http = {
  post: vi.fn(),
  put: vi.fn(),
}

vi.mock('@/shared/api/http', () => ({
  default: http,
}))

describe('cluster task api contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('posts only fields accepted by GroupTaskCreateSerializer', async () => {
    const { saveClusterTaskApi } = await import('./clusterTask')
    const payload = {
      taskName: 'backup',
      name: 'legacy-name',
      group: 1,
      node_list: ['node-1'],
      execCount: '1',
      execType: 'interval',
      command: 'echo ok',
      execPath: '/tmp',
      enable: true,
      execInterval: 10,
      skip_if_running: true,
    } as unknown as SaveClusterTaskPayload

    saveClusterTaskApi(payload)

    expect(http.post).toHaveBeenCalledWith('/api/group-tasks', {
      uuid: undefined,
      taskName: 'backup',
      group: 1,
      execCount: '1',
      execType: 'interval',
      command: 'echo ok',
      execPath: '/tmp',
      enable: true,
      execTime: undefined,
      execInterval: 10,
      execCycle: undefined,
    })
  })

  it('puts sanitized update payload to the task detail route', async () => {
    const { saveClusterTaskApi } = await import('./clusterTask')

    saveClusterTaskApi({
      uuid: 'task-1',
      taskName: 'backup',
      group: 1,
      execCount: '1',
      execType: 'interval',
      command: 'echo ok',
      execPath: '/tmp',
      enable: true,
      execInterval: 10,
    })

    expect(http.put).toHaveBeenCalledWith('/api/group-tasks/task-1', {
      uuid: 'task-1',
      taskName: 'backup',
      group: 1,
      execCount: '1',
      execType: 'interval',
      command: 'echo ok',
      execPath: '/tmp',
      enable: true,
      execTime: undefined,
      execInterval: 10,
      execCycle: undefined,
    })
  })

  it('serializes datetime-local task schedules as explicit UTC instants', async () => {
    const { saveClusterTaskApi } = await import('./clusterTask')

    saveClusterTaskApi({
      taskName: 'utc-schedule',
      group: 1,
      execCount: '1',
      execType: 'date-time',
      command: 'echo ok',
      execPath: '/tmp',
      enable: true,
      execTime: '2099-01-01T12:00',
    })

    expect(http.post.mock.calls[0][1].execTime).toMatch(/Z$/)
  })
})
