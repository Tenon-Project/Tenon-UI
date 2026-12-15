export function isSettingOtpChallenge(status: unknown, body: unknown): boolean {
  if (status !== 403 || !body || typeof body !== 'object' || !('message' in body)) return false
  const message = body.message
  return !!message && typeof message === 'object' && 'key' in message && message.key === 'api.setting.otpRequired'
}
