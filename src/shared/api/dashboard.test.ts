import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = {
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}

vi.mock('@/shared/api/http', () => ({
  default: http,
}))

describe('dashboard api contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('gets recent dashboard tasks from the backend route', async () => {
    const { getDashboardTasksApi } = await import('./dashboard')

    getDashboardTasksApi({ source: 'cluster_command', limit: 5 })

    expect(http.get).toHaveBeenCalledWith('/api/dashboard/tasks', {
      params: { source: 'cluster_command', limit: 5 },
    })
  })
})
