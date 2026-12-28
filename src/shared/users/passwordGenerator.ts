/**
 * 强密码生成与强度评估工具，供新增用户和管理员重置密码表单复用。
 */

const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const LOWER_CHARS = 'abcdefghijkmnopqrstuvwxyz'
const DIGIT_CHARS = '23456789'
const SYMBOL_CHARS = '!@#$%^&*-_=+'
const ALL_CHARS = UPPER_CHARS + LOWER_CHARS + DIGIT_CHARS + SYMBOL_CHARS

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4
  hasMinLength: boolean
  hasLower: boolean
  hasUpper: boolean
  hasDigit: boolean
  hasSymbol: boolean
  color: 'error' | 'warning' | 'info' | 'success'
  labelKey: string
}

function randomIndex(max: number): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    crypto.getRandomValues(buf)
    return buf[0] % max
  }
  return Math.floor(Math.random() * max)
}

/**
 * 生成包含大小写字母、数字与符号的随机强密码（避开易混淆字符 0/O/1/l/I）。
 *
 * @param length 目标长度（至少 12 位，默认 16 位）
 */
export function generateStrongPassword(length = 16): string {
  const size = Math.max(12, Math.min(64, Math.floor(length)))
  const chars: string[] = [
    UPPER_CHARS[randomIndex(UPPER_CHARS.length)],
    LOWER_CHARS[randomIndex(LOWER_CHARS.length)],
    DIGIT_CHARS[randomIndex(DIGIT_CHARS.length)],
    SYMBOL_CHARS[randomIndex(SYMBOL_CHARS.length)],
  ]
  while (chars.length < size) {
    chars.push(ALL_CHARS[randomIndex(ALL_CHARS.length)])
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1)
    const tmp = chars[i]
    chars[i] = chars[j]
    chars[j] = tmp
  }
  return chars.join('')
}

/**
 * 评估密码复杂度，用于表单实时提示（不做硬拦截，最终策略仍由后端校验）。
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const value = String(password || '')
  const hasMinLength = value.length >= 8
  const hasLower = /[a-z]/.test(value)
  const hasUpper = /[A-Z]/.test(value)
  const hasDigit = /\d/.test(value)
  const hasSymbol = /[^A-Za-z0-9]/.test(value)

  if (!value) {
    return {
      score: 0,
      hasMinLength,
      hasLower,
      hasUpper,
      hasDigit,
      hasSymbol,
      color: 'error',
      labelKey: 'userManagement.passwordStrength.empty',
    }
  }

  let points = 0
  if (value.length >= 6) points += 1
  if (value.length >= 10) points += 1
  const kindCount = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length
  if (kindCount >= 2) points += 1
  if (kindCount >= 3 && value.length >= 8) points += 1
  if (kindCount === 4 && value.length >= 12) points += 1

  const score = Math.min(4, Math.max(1, points)) as 1 | 2 | 3 | 4
  const map: Record<1 | 2 | 3 | 4, { color: PasswordStrengthResult['color']; labelKey: string }> = {
    1: { color: 'error', labelKey: 'userManagement.passwordStrength.weak' },
    2: { color: 'warning', labelKey: 'userManagement.passwordStrength.fair' },
    3: { color: 'info', labelKey: 'userManagement.passwordStrength.good' },
    4: { color: 'success', labelKey: 'userManagement.passwordStrength.strong' },
  }
  return {
    score,
    hasMinLength,
    hasLower,
    hasUpper,
    hasDigit,
    hasSymbol,
    color: map[score].color,
    labelKey: map[score].labelKey,
  }
}
