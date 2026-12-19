import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  enable2FA: false,
  forceTwoFactorBind: null as boolean | null,
  verifyDialog: vi.fn(),
}))

vi.mock('@/plugins/pinia', () => ({ default: {} }))
vi.mock('@/store/userInfo', () => ({
  useUserStore: () => ({ enable2FA: mocks.enable2FA }),
}))
vi.mock('@/store/webSiteSetting', () => ({
  useWebsiteSettingStore: () => ({ serverConfig: { forceTwoFactorBind: mocks.forceTwoFactorBind } }),
}))
vi.mock('@/scripts/utils/dialogs', () => ({
  default: { showVerifyTwoFactorDialog: () => mocks.verifyDialog() },
}))

import { collectOperationTwoFactorCode, requiresOperationTwoFactor } from './operationGate'

describe('operationGate', () => {
  beforeEach(() => {
    mocks.enable2FA = false
    mocks.forceTwoFactorBind = null
    mocks.verifyDialog.mockReset()
  })

  it('skips the prompt when the account has no two-factor method bound', async () => {
    await expect(collectOperationTwoFactorCode()).resolves.toBe('')
    expect(mocks.verifyDialog).not.toHaveBeenCalled()
  })

  it('prompts when the account has a two-factor method bound', async () => {
    mocks.enable2FA = true
    mocks.verifyDialog.mockResolvedValue('123456')

    await expect(collectOperationTwoFactorCode()).resolves.toBe('123456')
    expect(mocks.verifyDialog).toHaveBeenCalledTimes(1)
  })

  it('prompts when the site forces two-factor binding', async () => {
    mocks.forceTwoFactorBind = true
    mocks.verifyDialog.mockResolvedValue('654321')

    await expect(collectOperationTwoFactorCode()).resolves.toBe('654321')
  })

  it('returns null when the user dismisses the prompt', async () => {
    mocks.enable2FA = true
    mocks.verifyDialog.mockRejectedValue(new Error('close'))

    await expect(collectOperationTwoFactorCode()).resolves.toBeNull()
    expect(requiresOperationTwoFactor()).toBe(true)
  })
})
