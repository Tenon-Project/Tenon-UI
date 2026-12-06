import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  put: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    put: (...args: unknown[]) => mocks.put(...args),
  },
}))

import { editSettingApi } from './setting'

describe('setting API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends settings updates as the backend top-level object contract', async () => {
    mocks.put.mockResolvedValue({ data: { status: 1 } })
    const payload = {
      base: { website_name: 'Tenon' },
      message: { message_send_type: ['site'] },
    }

    await editSettingApi(payload)

    expect(mocks.put).toHaveBeenCalledWith('/api/settings/', payload)
  })
})
