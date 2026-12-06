/**
 * 统一前端 LP 权限匹配与解析引擎（与后端 matcher.py / resolver.py 语义完全一致）。
 */
import type { PermissionContexts, UserPermissionSnapshot } from '@/types/permission'

export type PermissionMode = 'all' | 'any' | 'public' | 'internal'

export interface PermissionRequirement {
  mode: PermissionMode
  codes?: string[]
}

export function can(code: string): PermissionRequirement {
  return { mode: 'all', codes: [code] }
}

export function canAny(...codes: string[]): PermissionRequirement {
  return { mode: 'any', codes }
}

export function canAll(...codes: string[]): PermissionRequirement {
  return { mode: 'all', codes }
}

export const publicRoute: PermissionRequirement = { mode: 'public' }
export const internalRoute: PermissionRequirement = { mode: 'internal' }

/**
 * 计算节点表达式对目标权限码的匹配特异度；不匹配返回 null。
 * 精确 (1000) > 段级通配 (500+) > 子树通配 (100+) > 全局 * (1)。
 */
export function matchNodeSpecificity(pattern: string, target: string): number | null {
  if (!pattern || !target) return null
  if (pattern === target) return 1000
  if (pattern === '*') return 1

  const patParts = pattern.split('.')
  const tgtParts = target.split('.')

  if (patParts.length === tgtParts.length && patParts.includes('*')) {
    let exactCount = 0
    let matched = true
    for (let i = 0; i < patParts.length; i += 1) {
      if (patParts[i] === '*') continue
      if (patParts[i] !== tgtParts[i]) {
        matched = false
        break
      }
      exactCount += 1
    }
    if (matched) {
      const isPureSubtree = patParts[patParts.length - 1] === '*' && !patParts.slice(0, -1).includes('*')
      if (isPureSubtree) {
        return 100 + (patParts.length - 1) * 10
      }
      return 500 + exactCount * 10
    }
  }

  if (patParts[patParts.length - 1] === '*' && !patParts.slice(0, -1).includes('*')) {
    const prefix = patParts.slice(0, -1)
    if (tgtParts.length >= prefix.length + 1 && prefix.every((seg, idx) => tgtParts[idx] === seg)) {
      return 100 + prefix.length * 10
    }
  }

  return null
}

export function matchesPermissionNode(pattern: string, target: string): boolean {
  return matchNodeSpecificity(pattern, target) !== null
}

function contextMatches(ruleCtx: PermissionContexts | undefined, queryCtx: PermissionContexts | undefined): boolean {
  if (!ruleCtx) return true
  const entries = Object.entries(ruleCtx)
  if (entries.length === 0) return true
  if (!queryCtx) return false
  return entries.every(([k, v]) => queryCtx[k] === v)
}

export function evaluatePermissionSnapshot(
  snapshot: UserPermissionSnapshot | null | undefined,
  code: string,
  context?: PermissionContexts,
  nowTs: number = Date.now() / 1000,
): boolean {
  if (!snapshot) return false
  if (snapshot.is_superuser) return true

  let bestScore: [number, number, number, number, number, number] | null = null
  let bestValue = false

  for (const rule of snapshot.rules || []) {
    if (rule.expires_at_ts != null && rule.expires_at_ts <= nowTs) continue
    if (!contextMatches(rule.contexts, context)) continue
    const specificity = matchNodeSpecificity(rule.node, code)
    if (specificity === null) continue

    const sourceTier = rule.source_type === 'user' ? 2 : 1
    const weight = sourceTier === 2 ? 0 : (rule.weight || 0)
    const ctxSpec = rule.contexts ? Object.keys(rule.contexts).length : 0
    const denyBonus = rule.value ? 0 : 1
    const score: [number, number, number, number, number, number] = [
      sourceTier,
      weight,
      ctxSpec,
      specificity,
      denyBonus,
      -(rule.depth || 0),
    ]

    if (!bestScore || compareScores(score, bestScore) > 0) {
      bestScore = score
      bestValue = Boolean(rule.value)
    }
  }

  return bestScore !== null ? bestValue : false
}

function compareScores(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

export function hasPermission(
  requirement: PermissionRequirement,
  grantedCodes: string[],
  isSuperUser = false,
  snapshot?: UserPermissionSnapshot | null,
  context?: PermissionContexts,
): boolean {
  if (isSuperUser || snapshot?.is_superuser) return true
  if (requirement.mode === 'public') return true
  if (requirement.mode === 'internal') return false
  if (!requirement.codes?.length) return true

  const checkOne = (code: string): boolean => {
    if (snapshot) {
      return evaluatePermissionSnapshot(snapshot, code, context)
    }
    if (grantedCodes.includes('*')) return true
    return grantedCodes.some((pattern) => matchesPermissionNode(pattern, code))
  }

  if (requirement.mode === 'any') {
    return requirement.codes.some(checkOne)
  }
  return requirement.codes.every(checkOne)
}
