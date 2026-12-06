import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  showApiError: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: mocks.get,
    post: mocks.post,
    put: mocks.put,
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiError: mocks.showApiError,
  },
}))

import users, { approvePasswordResetRequestApi, editInfoApi, getPasswordResetRequestsApi, rejectPasswordResetRequestApi, updatePasswordApi, updateUserInfoApi } from './users'

describe('users API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('wraps user update payload in the backend data contract', async () => {
    mocks.put.mockResolvedValue({ data: { status: 1 } })

    await updateUserInfoApi(1, { roleId: 2 })

    expect(mocks.put).toHaveBeenCalledWith('/api/users/1', {
      data: { roleId: 2 },
    })
  })

  it('keeps current-user profile updates in the backend data contract', async () => {
    mocks.put.mockResolvedValue({ data: { status: 1 } })

    await editInfoApi({ data: { userName: 'admin', email: 'admin@example.com' } })

    expect(mocks.put).toHaveBeenCalledWith('/api/users/me', {
      data: { userName: 'admin', email: 'admin@example.com' },
    })
  })

  it('wraps flat password updates in the backend data contract', async () => {
    mocks.post.mockResolvedValue({ data: { status: 1 } })

    await updatePasswordApi({
      oldEncryptedPassword: 'pqc1.old',
      newEncryptedPassword: 'pqc1.new',
      code: '',
    })

    expect(mocks.post).toHaveBeenCalledWith('/api/users/me/password', {
      data: {
        oldEncryptedPassword: 'pqc1.old',
        newEncryptedPassword: 'pqc1.new',
        code: '',
      },
    })
  })

  it('requests password reset approvals with the unified pagination params', async () => {
    mocks.get.mockResolvedValue({ data: { status: 1, data: { list: [], maxPage: 0, currentPage: 1 } } })

    await getPasswordResetRequestsApi({ page: 1, pageSize: 20 })

    expect(mocks.get).toHaveBeenCalledWith('/api/users/password-reset-requests', {
      params: { page: 1, pageSize: 20 },
    })
  })

  it('uses UUID string ids for password reset approval actions', async () => {
    const requestId = '8d9e0bf6-9441-47dd-8ca8-e571f0b22897'
    mocks.post.mockResolvedValue({ data: { status: 1 } })

    await approvePasswordResetRequestApi(requestId)
    await rejectPasswordResetRequestApi(requestId)

    expect(mocks.post).toHaveBeenNthCalledWith(1, `/api/users/password-reset-requests/${requestId}/approve`)
    expect(mocks.post).toHaveBeenNthCalledWith(2, `/api/users/password-reset-requests/${requestId}/reject`)
  })

  it('shows API errors and keeps the rejection visible to callers', async () => {
    const error = new Error('bad request')
    mocks.put.mockRejectedValue(error)

    await expect(users.updateUserInfo(null, 1, { userName: 'ab' })).rejects.toBe(error)
    expect(mocks.showApiError).toHaveBeenCalledWith(null, error, 'common.feedback.operationFailed')
  })
})
