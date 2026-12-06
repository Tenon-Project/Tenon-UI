export type TwoFactorScope = 'login' | 'operation' | 'bind' | 'unbind' | string

export interface TwoFactorVerifierStyle {
  id: string
  style: string
  component: string
  layout?: string
  title?: string
  description?: string
  icon?: string
  order?: number
  scopes?: string[]
  input?: Record<string, any>
  challenge?: Record<string, any>
  props?: Record<string, any>
  component_meta?: Record<string, any>
  i18n?: Record<string, any>
}

export interface TwoFactorMethod {
  id: string
  name?: string
  label?: string
  type?: string
  icon?: string
  challenge_required?: boolean
  client_config?: Record<string, any>
  verifier_styles?: TwoFactorVerifierStyle[]
  default_verifier_style?: string
  [key: string]: any
}

export function normalizeTwoFactorMethod(raw: any): TwoFactorMethod | null {
  if (!raw || !raw.id) return null
  const verifierStyles = Array.isArray(raw.verifier_styles)
    ? raw.verifier_styles.filter((style: any) => style && style.id && style.component)
    : []
  return {
    ...raw,
    id: String(raw.id),
    name: raw.name || raw.label || raw.id,
    verifier_styles: verifierStyles,
    default_verifier_style: raw.default_verifier_style || raw.defaultVerifierStyle || '',
    client_config: raw.client_config && typeof raw.client_config === 'object' ? raw.client_config : {},
  }
}

export function getTwoFactorMethodsFromState(state: Record<string, any> = {}): TwoFactorMethod[] {
  const methods = Array.isArray(state.methods) && state.methods.length
    ? state.methods
    : (Array.isArray(state.available_methods) ? state.available_methods : [])
  return methods
    .map(normalizeTwoFactorMethod)
    .filter(Boolean) as TwoFactorMethod[]
}

export function selectTwoFactorMethod(methods: TwoFactorMethod[], preferredMethodId = ''): TwoFactorMethod | null {
  const normalized = Array.isArray(methods) ? methods : []
  const preferred = String(preferredMethodId || '').trim()
  if (preferred) {
    const matched = normalized.find((method) => method.id === preferred)
    if (matched) return matched
  }
  return normalized[0] || null
}

export function mergeTwoFactorMethod(base: any, update: any): TwoFactorMethod | null {
  const normalizedBase = normalizeTwoFactorMethod(base) || (base?.id ? { id: String(base.id) } as TwoFactorMethod : null)
  const normalizedUpdate = normalizeTwoFactorMethod({
    ...(normalizedBase || {}),
    ...(update || {}),
    id: update?.method || update?.id || normalizedBase?.id,
    name: update?.name || normalizedBase?.name,
    verifier_styles: update?.verifier_styles || normalizedBase?.verifier_styles || [],
    default_verifier_style: update?.default_verifier_style || normalizedBase?.default_verifier_style || '',
    client_config: update?.client_config || normalizedBase?.client_config || {},
  })
  return normalizedUpdate
}

export function selectTwoFactorStyle(
  method: TwoFactorMethod | null | undefined,
  scope: TwoFactorScope = 'operation',
  preferredStyleId = '',
): TwoFactorVerifierStyle | null {
  const styles = Array.isArray(method?.verifier_styles) ? method!.verifier_styles! : []
  if (!styles.length) return null
  const wanted = String(preferredStyleId || method?.default_verifier_style || '').trim()
  if (wanted) {
    const exact = styles.find((style) => style.id === wanted)
    if (exact && styleSupportsScope(exact, scope)) return exact
  }
  const scoped = styles.find((style) => styleSupportsScope(style, scope))
  return scoped || styles[0] || null
}

export function styleSupportsScope(style: TwoFactorVerifierStyle, scope: TwoFactorScope): boolean {
  const scopes = Array.isArray(style.scopes) ? style.scopes : []
  if (!scopes.length) return true
  return scopes.includes(String(scope || 'operation'))
}

export function inputLengthForStyle(style: TwoFactorVerifierStyle | null | undefined, fallback = 6): number {
  const raw = style?.input?.length ?? style?.props?.length ?? fallback
  const value = Number(raw)
  if (!Number.isFinite(value)) return fallback
  return Math.max(1, Math.min(64, Math.floor(value)))
}

export function challengeRequiredForStyle(style: TwoFactorVerifierStyle | null | undefined): boolean {
  return Boolean(style?.challenge?.required)
}
