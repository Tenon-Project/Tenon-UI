import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = {
  get: vi.fn(),
}

vi.mock('@/shared/api/http', () => ({
  default: http,
}))

describe('screen api contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('gets the screen snapshot from the backend route', async () => {
    const { getScreenDataApi } = await import('./screen')

    getScreenDataApi()

    expect(http.get).toHaveBeenCalledWith('/api/screen/data')
  })
})
