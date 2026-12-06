import { i18n } from '@/i18n'

const CODE_KEY_MAP: Record<string, string> = {
  TOKEN_MISSING: 'api.auth.tokenMissing',
  TOKEN_EXPIRED: 'api.auth.tokenExpired',
  TOKEN_REVOKED: 'api.auth.tokenRevoked',
  TOKEN_INVALID: 'api.auth.tokenInvalid',
  ACCOUNT_DISABLED: 'api.auth.accountDisabled',
  ACCOUNT_LOCKED: 'api.auth.accountLocked',
  IP_LOCKED: 'api.auth.ipLocked',
  CAPTCHA_REQUIRED: 'api.auth.captchaRequired',
  INVALID_CAPTCHA: 'api.auth.invalidCaptcha',
  CAPTCHA_PROVIDER_ERROR: 'api.auth.captchaProviderError',
  CAPTCHA_PROVIDER_TIMEOUT: 'api.auth.captchaProviderError',
  PERMISSION_DENIED: 'api.common.permissionDenied',
  PLUGIN_DEPENDENCY_MISSING: 'api.plugin.dependencyMissing',
  PLUGIN_AGREEMENT_REQUIRED: 'api.plugin.agreementsNeedAcceptanceBeforeEnable',
}

function t(key: string, params: Record<string, any> = {}): string {
  return i18n.global.t(key, params)
}

function te(key: string): boolean {
  return !!key && i18n.global.te(key)
}

interface MessagePayload {
  status?: boolean
  message?: string | { key?: unknown; params?: Record<string, any>; fallback?: string }
  messageKey?: string
  messageParams?: Record<string, any>
  msgKey?: string
  msgParams?: Record<string, any>
  msg?: string
  errorKey?: string
  errorParams?: Record<string, any>
  error_message?: string
  code?: string
  data?: any
  detail?: string
}

function normalizePayload(input: any): MessagePayload {
  if (!input) return {}
  if (input.response?.data) return input.response.data
  if (Object.prototype.hasOwnProperty.call(input, 'status') || input.message || input.code) {
    return input
  }
  if (input.data && (input.data.message || input.data.code)) {
    return input.data
  }
  return input
}

function translateCandidate(key: unknown, params: Record<string, any> = {}): string {
  if (typeof key !== 'string' || !key) return ''
  if (te(key)) return t(key, params)
  const apiKey = key.startsWith('api.') ? key : `api.${key}`
  if (te(apiKey)) return t(apiKey, params)
  return ''
}

function getMessageParams(payload: MessagePayload, params: Record<string, any> = {}): Record<string, any> {
  const message = payload.message && typeof payload.message === 'object' ? payload.message : {}
  const data = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data) ? payload.data : {}
  const dependencies = Array.isArray(data.missing_or_disabled_dependencies)
    ? data.missing_or_disabled_dependencies.join(', ')
    : data.missing_or_disabled_dependencies
  return {
    ...params,
    ...(message.params || {}),
    ...(payload.messageParams || {}),
    ...(payload.msgParams || {}),
    ...(payload.errorParams || {}),
    ...(dependencies ? { dependencies } : {}),
  }
}

function getPayloadMessageKey(payload: MessagePayload): string {
  const message = payload.message && typeof payload.message === 'object' ? payload.message : {}
  const messageKey = typeof message.key === 'string' ? message.key : ''
  return (
    messageKey
    || payload.messageKey
    || payload.msgKey
    || payload.errorKey
    || ''
  )
}

function parseI18nTextString(value: string): Record<string, any> | null {
  const trimmed = value.trim()
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null
  try {
    const parsed = JSON.parse(trimmed)
    if (parsed && typeof parsed === 'object' && typeof parsed.key === 'string') {
      return parsed
    }
  } catch (_error) {
    return null
  }
  return null
}

export function resolveI18nText(value: any): string {
  if (typeof value === 'string') {
    const parsed = parseI18nTextString(value)
    if (parsed) return resolveI18nText(parsed)
    return value
  }
  if (value && typeof value === 'object' && typeof value.key === 'string') {
    if (te(value.key)) return t(value.key, value.params || {})
    return typeof value.fallback === 'string' ? value.fallback : value.key
  }
  return value != null ? String(value) : ''
}

export function getApiMessage(input: any, fallback = 'common.feedback.operationFailed', params: Record<string, any> = {}): string {
  const payload = normalizePayload(input)
  const messageParams = getMessageParams(payload, params)

  const translated = translateCandidate(getPayloadMessageKey(payload), messageParams)
  if (translated) return translated

  const payloadCode = typeof payload.code === 'string' ? payload.code : ''
  const codeMessage = translateCandidate(CODE_KEY_MAP[payloadCode] || payloadCode, messageParams)
  if (codeMessage) return codeMessage

  if (payload.status === false && payload.code === 'PLUGIN_DEPENDENCY_MISSING' && messageParams.dependencies) {
    const dependencyMessage = translateCandidate('api.plugin.dependencyMissing', messageParams)
    if (dependencyMessage) return dependencyMessage
  }

  const fallbackMessage = translateCandidate(fallback, messageParams) || fallback
  return fallbackMessage
}
