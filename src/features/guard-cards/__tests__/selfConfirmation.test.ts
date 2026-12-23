import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({ list: vi.fn(), issue: vi.fn(), user: { id: 9 }, permission: true }))
vi.mock('@/shared/api/guard', () => ({
  guardConfirmations: (...args: unknown[]) => mocks.list(...args),
  guardReissueConfirmationLink: (...args: unknown[]) => mocks.issue(...args),
}))
vi.mock('@/shared/session/user', () => ({
  currentUserSnapshot: () => mocks.user, hasPermission: () => mocks.permission,
}))
vi.mock('@/shared/auth/tokenStorage', async () => {
  const vue = await import('vue')
  return { authenticationRevision: vue.ref(1) }
})
import { selfConfirmation, openSelfConfirmation, selfConfirmationAccepted,
  selfConfirmationCancelled, closeSelfConfirmationOnContextChange } from '../surfaces/selfConfirmation'
const id = '123e4567-e89b-12d3-a456-426614174001'
const other = '123e4567-e89b-12d3-a456-426614174002'
const row = { id, mode: 'async', status: 'challenged', can_reissue: true }

beforeEach(() => {
  mocks.list.mockReset()
  mocks.issue.mockReset().mockResolvedValue({ ticket: 'one-time-ticket' })
  mocks.permission = true
  mocks.user.id = -1
  closeSelfConfirmationOnContextChange()
  mocks.user.id = 9
})

describe('inline self confirmation', () => {
  it.each([
    { items: [] }, { items: [{ ...row, mode: 'sync' }] }, { items: [{ ...row, can_reissue: false }] },
    { items: [{ ...row, id: other }] }, { items: [{ ...row, status: 'confirmed' }] },
  ])('does not open a record without the exact self async eligibility', async ({ items }) => {
    mocks.list.mockResolvedValue({ items })
    expect(await openSelfConfirmation(id)).toBe('pending')
    expect(mocks.issue).not.toHaveBeenCalled()
    expect(selfConfirmation.value).toBeNull()
  })
  it('opens the exact confirmed self ticket and only resolves success after execution', async () => {
    mocks.list.mockResolvedValueOnce({ items: [row] }).mockResolvedValueOnce({ items: [{ ...row, status: 'succeeded' }] })
    const result = openSelfConfirmation(id)
    await flushPromises()
    expect(selfConfirmation.value).toEqual({ id, ticket: 'one-time-ticket' })
    expect(await openSelfConfirmation(id)).toBe('pending')
    await selfConfirmationAccepted(id)
    expect(await result).toBe('succeeded')
    expect(mocks.issue).toHaveBeenCalledTimes(1)
    expect(selfConfirmation.value).toBeNull()
  })
  it('clears pending UI when identity changes and never opens another user’s ticket', async () => {
    mocks.list.mockResolvedValue({ items: [row] })
    const result = openSelfConfirmation(id)
    await flushPromises()
    expect(selfConfirmation.value?.id).toBe(id)
    mocks.user.id = 10
    closeSelfConfirmationOnContextChange()
    expect(await result).toBe('pending')
    expect(selfConfirmation.value).toBeNull()
  })
  it('does not issue a request on missing permission and cancellation is exact', async () => {
    mocks.permission = false
    expect(await openSelfConfirmation(id)).toBe('pending')
    expect(mocks.list).not.toHaveBeenCalled()
    mocks.permission = true
    mocks.list.mockResolvedValue({ items: [row] })
    const result = openSelfConfirmation(id)
    await flushPromises()
    selfConfirmationCancelled(other)
    expect(selfConfirmation.value?.id).toBe(id)
    selfConfirmationCancelled(id)
    expect(await result).toBe('cancelled')
  })
  it('treats failed execution as failure, not receipt success', async () => {
    mocks.list.mockResolvedValueOnce({ items: [row] }).mockResolvedValueOnce({ items: [{ ...row, status: 'failed' }] })
    const result = openSelfConfirmation(id)
    await flushPromises()
    await selfConfirmationAccepted(id)
    expect(await result).toBe('failed')
  })
})
