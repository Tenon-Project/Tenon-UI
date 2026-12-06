import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: mocks.get,
    post: mocks.post,
  },
}))

import twoFactorApi from './two_factor'

describe('two factor API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('verifies code with POST body instead of query params', async () => {
    mocks.post.mockResolvedValue({ data: { status: 1 } })

    await new twoFactorApi.verify().verifyCode('123456', 'totp')

    expect(mocks.post).toHaveBeenCalledWith('/api/auth/2fa/verify', {
      code: '123456',
      method: 'totp',
    })
    expect(mocks.get).not.toHaveBeenCalled()
  })
})
