import { describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/api/http', () => ({
  default: {
    get: vi.fn(),
  },
}))

import http from '@/shared/api/http'
import { getSchedulerOverviewApi } from './scheduler'

describe('scheduler api', () => {
  it('calls overview endpoint', async () => {
    ;(http.get as any).mockResolvedValue({ data: { total: 0, jobs: [] } })
    const res = await getSchedulerOverviewApi()
    expect(http.get).toHaveBeenCalledWith('/api/scheduler/overview/')
    expect(res.data.total).toBe(0)
  })
})
