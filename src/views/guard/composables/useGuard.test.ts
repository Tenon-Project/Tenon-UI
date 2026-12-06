import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GuardPreflightResult, GuardReceipt } from '@/shared/api/guard'

const mocks = vi.hoisted(() => ({
  guardPreflight: vi.fn(),
  guardConfirm: vi.fn(),
}))

vi.mock('@/shared/api/guard', () => ({
  guardPreflight: mocks.guardPreflight,
  guardConfirm: mocks.guardConfirm,
}))

import { useGuard } from './useGuard'

const guardPreflight = mocks.guardPreflight
const guardConfirm = mocks.guardConfirm

function preflightResult(overrides: Partial<GuardPreflightResult>): GuardPreflightResult {
  return {
    outcome: 'pass',
    risk: 3,
    risk_explanations: [],
    confirm_strength: null,
    step_up_required: false,
    cooldown_seconds: 0,
    challenge_id: 'challenge-1',
    payload_hash: 'hash',
    grant_hit: null,
    degraded_from: null,
    preview: null,
    receipt: {
      guard_id: 'guard-1',
      kind_id: 'demo.action',
      payload_hash: 'hash',
      revision: 1,
      actor_user_id: 1,
      issued_at: '',
      expires_at: null,
      token: 'receipt-token',
    },
    ...overrides,
  }
}

describe('useGuard.run', () => {
  beforeEach(() => {
    guardPreflight.mockReset()
    guardConfirm.mockReset()
  })

  it('预检放行时携带回执提交业务接口', async () => {
    guardPreflight.mockResolvedValue(preflightResult({ outcome: 'pass' }))
    const submit = vi.fn().mockResolvedValue('done-value')
    const guard = useGuard()

    await expect(
      guard.run({ kind: 'demo.action', payload: { x: 1 }, submit }),
    ).resolves.toEqual({ state: 'done', value: 'done-value' })
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'receipt-token' }),
    )
    expect(guard.confirmOpen.value).toBe(false)
  })

  it('需要确认时打开宿主确认框并在确认后提交', async () => {
    guardPreflight.mockResolvedValue(
      preflightResult({ outcome: 'confirm', confirm_strength: 'click', receipt: null }),
    )
    const submit = vi.fn().mockResolvedValue('confirmed-value')
    const guard = useGuard()

    const running = guard.run({
      kind: 'demo.action',
      payload: {},
      submit,
    })
    await vi.waitFor(() => expect(guard.confirmOpen.value).toBe(true))
    expect(guard.confirmPreflight.value?.outcome).toBe('confirm')
    expect(submit).not.toHaveBeenCalled()

    const receipt = preflightResult({}).receipt as GuardReceipt
    guard.completeConfirm(receipt)
    await expect(running).resolves.toEqual({
      state: 'done',
      value: 'confirmed-value',
    })
    expect(submit).toHaveBeenCalledWith(receipt)
    expect(guard.confirmOpen.value).toBe(false)
  })

  it('取消确认返回 cancelled 且不提交业务接口', async () => {
    guardPreflight.mockResolvedValue(
      preflightResult({ outcome: 'confirm', confirm_strength: 'click', receipt: null }),
    )
    const submit = vi.fn()
    const guard = useGuard()

    const running = guard.run({ kind: 'demo.action', payload: {}, submit })
    await vi.waitFor(() => expect(guard.confirmOpen.value).toBe(true))
    guard.cancelConfirm()

    await expect(running).resolves.toEqual({ state: 'cancelled' })
    expect(submit).not.toHaveBeenCalled()
  })

  it('需要团队审批时调用业务异步提交接口', async () => {
    guardPreflight.mockResolvedValue(preflightResult({ outcome: 'approval', receipt: null }))
    const submit = vi.fn()
    const submitPending = vi.fn().mockResolvedValue({ guard_id: 'guard-9' })
    const guard = useGuard()

    await expect(
      guard.run({
        kind: 'demo.action',
        payload: {},
        submit,
        submitPending,
      }),
    ).resolves.toEqual({
      state: 'pending_approval',
      value: { guard_id: 'guard-9' },
    })
    expect(submitPending).toHaveBeenCalledTimes(1)
    expect(submit).not.toHaveBeenCalled()
  })
})
