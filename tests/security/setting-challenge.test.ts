import { expect, it } from 'vitest'
import { isSettingOtpChallenge } from '@/shared/api/settingChallenge'

it('only prompts for the settings OTP challenge', () => {
  const challenge = { message: { key: 'api.setting.otpRequired' } }
  expect(isSettingOtpChallenge(403, challenge)).toBe(true)
  expect(isSettingOtpChallenge(401, challenge)).toBe(false)
  expect(isSettingOtpChallenge(403, { message: 'api.setting.otpRequired' })).toBe(false)
  expect(isSettingOtpChallenge(403, { message: { key: 'permissionDenied' } })).toBe(false)
  expect(isSettingOtpChallenge(403, null)).toBe(false)
})
