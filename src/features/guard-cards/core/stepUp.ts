import type { GuardConfirmPayload, GuardStepUpInfo } from '@/shared/api/guard'
import pqcEncrypt from '@/scripts/utils/pqcEncrypt'

/** No password fallback or cleartext transport is inferred from a missing policy. */
export async function prepareGuardStepUp(
  info: GuardStepUpInfo,
  required: boolean,
  method: string,
  code: string,
  password: string,
): Promise<GuardConfirmPayload> {
  if (!required) return { step_up_code: undefined, step_up_method: undefined }
  if (info.step_up_enrollment_required || (info.step_up_methods && !info.step_up_methods.includes(method))) {
    throw new Error('Guard step-up method unavailable')
  }
  if (method === 'password') {
    if (!info.step_up_methods?.includes('password') || !info.step_up_password_token || !password) {
      throw new Error('Guard password reauthentication unavailable')
    }
    const bundle = await pqcEncrypt.getPublicKey()
    const envelope = await pqcEncrypt.encryptPassword(JSON.stringify({ token: info.step_up_password_token, password }), bundle)
    return { step_up_method: 'password', step_up_encrypted_password: envelope, trust_seconds: 0 }
  }
  if (!method || !code) throw new Error('Guard step-up code required')
  return { step_up_code: code, step_up_method: method }
}
