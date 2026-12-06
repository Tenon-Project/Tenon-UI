/**
 * 权限组编辑器的语义辅助层。
 *
 * 提供三件事：
 * 1. 按后端 LP 裁决顺序（权重 → 上下文特异度 → 节点特异度 → 同权重拒绝优先 → 继承深度）
 *    计算编辑中快照的勾选状态，使界面与真实生效结果一致；
 * 2. 判断本组写入一条显式规则能否改变某个已生效结果，避免提交"写了也不生效"的配置；
 * 3. 生成节点差量补丁，确保未改动的（含已过期的）历史记录不会被重新提交。
 */
import { matchNodeSpecificity } from '@/shared/auth/permission'
import type {
  EffectivePermissionEntry,
  GroupInheritanceLink,
  PermissionContexts,
  PermissionGroupDetail,
  PermissionNodeItem,
} from '@/types/permission'

/** 规则来源：本组节点或继承自父组（父组数据仅能由服务端有效权限给出）。 */
export type EditorRuleSource = 'local' | 'inherited'

/** 生效结果的来源：本组显式规则、继承规则，或未命中任何规则（默认拒绝）。 */
export type EditorDecisionSource = 'local' | 'inherited' | 'none'

/** 参与裁决的单个候选规则。 */
export interface EditorCandidate {
  /** 命中的节点表达式 */
  node: string
  /** 规则取值（true 允许 / false 拒绝） */
  value: boolean
  /** 规则所属组的权重 */
  weight: number
  /** 节点表达式对目标权限码的匹配特异度 */
  specificity: number
  /** 规则来源 */
  source: EditorRuleSource
  /** 来源权限组标识 */
  sourceGroupKey: string
  /** 来源权限组名称 */
  sourceGroupName: string
}

/** 单个权限码在编辑中的有效状态。 */
export interface EditorItemState {
  /** 按当前编辑中快照计算出的最终结果 */
  allowed: boolean
  /** 最终结果的来源 */
  source: EditorDecisionSource
  /** 决定最终结果的节点表达式 */
  matchedNode: string | null
  /** 决定最终结果的权限组标识 */
  sourceGroupKey: string
  /** 决定最终结果的权限组名称 */
  sourceGroupName: string
  /** 本组写入反向显式规则能否改变该结果 */
  overridable: boolean
  /** 阻止本组覆盖的规则；可覆盖时为 null */
  blocker: EditorCandidate | null
  /** 本组是否已存在命中的全局规则（含通配符） */
  hasLocalRule: boolean
  /** 本组命中规则存在但均已过期，且无其它来源授权 */
  expiredOnly: boolean
}

/** 计算有效状态所需的编辑上下文。 */
export interface EditorEvaluationContext {
  /** 本组权重（本组写入的规则都按该权重参与裁决） */
  groupWeight: number
  /** 编辑中的本组节点规则 */
  localNodes: PermissionNodeItem[]
  /** 服务端返回的持久化有效权限（含本组规则与继承结果） */
  effective: Record<string, EffectivePermissionEntry>
  /** 由当前已选父组实时聚合的继承有效权限；提供后优先级高于服务端初始快照中的继承推断 */
  inheritedEffective?: Record<string, EffectivePermissionEntry>
  /** 本组唯一标识，用于区分"继承结果"与"本组自身结果" */
  ownGroupKey: string
  /** 当前时间戳（毫秒），用于过期判定与测试注入 */
  nowTs?: number
}

/** 简易模式勾选时需要执行的动作。 */
export type SimpleToggleAction = 'none' | 'set-local-allow' | 'set-local-deny' | 'remove-local-allow' | 'remove-local-deny' | 'blocked'

/** 简易模式勾选动作规划结果。 */
export interface SimpleTogglePlan {
  /** 需要执行的动作 */
  action: SimpleToggleAction
  /** 无法改变时的原因键（i18n 后缀） */
  reason: '' | 'blockedByHigherRule' | 'blockedByInheritedDeny'
  /** 阻止覆盖的规则 */
  blocker: EditorCandidate | null
}

/** 节点差量补丁。 */
export interface NodeDelta {
  /** 新增或需要修改的节点 */
  upsert: Array<Pick<PermissionNodeItem, 'node' | 'value' | 'contexts' | 'expiresAt' | 'remark'>>
  /** 需要删除的节点 */
  remove: Array<{ id?: number; node?: string; contexts?: PermissionContexts }>
  /** 用户改动过但已过期、无法重新提交的节点（调用方应提示） */
  blocked: PermissionNodeItem[]
}

/** 判断过期时间是否已失效。 */
export function isNodeExpired(expiresAt: string | null | undefined, nowTs: number = Date.now()): boolean {
  if (!expiresAt) return false
  const ts = Date.parse(expiresAt)
  if (Number.isNaN(ts)) return false
  return ts <= nowTs
}

/** 判断上下文是否为空（全局规则）。 */
export function isEmptyContexts(contexts: PermissionContexts | undefined): boolean {
  return !contexts || Object.keys(contexts).length === 0
}

/** 生成规范化上下文键（按 key 排序，忽略原始对象键顺序）。 */
export function contextKey(contexts: PermissionContexts | undefined): string {
  const entries = Object.entries(contexts || {}).sort(([a], [b]) => a.localeCompare(b))
  return JSON.stringify(entries)
}

/** 生成节点规则的稳定标识（后端以节点 + 上下文哈希唯一约束）。 */
export function nodeRuleKey(node: string, contexts: PermissionContexts | undefined): string {
  return `${node}\u0000${contextKey(contexts)}`
}

/**
 * 比较两个候选规则，返回正数表示 a 优先。
 * 与后端 `_rank_key` 一致：权重 > 上下文特异度 > 节点特异度 > 拒绝优先 > 继承深度（本实现始终为 0）。
 */
function compareCandidates(a: EditorCandidate, b: EditorCandidate): number {
  if (a.weight !== b.weight) return a.weight - b.weight
  if (a.specificity !== b.specificity) return a.specificity - b.specificity
  const denyA = a.value ? 0 : 1
  const denyB = b.value ? 0 : 1
  return denyA - denyB
}

function pickBest(candidates: EditorCandidate[]): EditorCandidate | null {
  let best: EditorCandidate | null = null
  for (const candidate of candidates) {
    if (!best || compareCandidates(candidate, best) > 0) best = candidate
  }
  return best
}

/** 收集本组所有命中的全局规则（含通配符）。 */
function collectLocalCandidates(
  code: string,
  ctx: EditorEvaluationContext,
  options: { includeExpired: boolean },
): EditorCandidate[] {
  const nowTs = ctx.nowTs ?? Date.now()
  const result: EditorCandidate[] = []
  for (const rule of ctx.localNodes) {
    if (!isEmptyContexts(rule.contexts)) continue
    if (!options.includeExpired && isNodeExpired(rule.expiresAt, nowTs)) continue
    const specificity = matchNodeSpecificity(rule.node, code)
    if (specificity === null) continue
    result.push({
      node: rule.node,
      value: rule.value,
      weight: ctx.groupWeight,
      specificity,
      source: 'local',
      sourceGroupKey: ctx.ownGroupKey,
      sourceGroupName: '',
    })
  }
  return result
}

/** 从当前激活的全局父组详情实时聚合继承基线（创建模式或父组变更时与服务端 LP 裁决一致）。 */
export function buildInheritedEffectivePermissions(
  parentLinks: GroupInheritanceLink[],
  parentDetails: Record<number, PermissionGroupDetail>,
  nowTs: number = Date.now(),
): Record<string, EffectivePermissionEntry> {
  const bestByCode = new Map<string, { candidate: EditorCandidate; entry: EffectivePermissionEntry }>()

  for (const link of parentLinks) {
    if (!isEmptyContexts(link.contexts) || isNodeExpired(link.expiresAt, nowTs)) continue
    const detail = parentDetails[link.parentId]
    if (!detail || detail.disable) continue

    for (const [code, entry] of Object.entries(detail.effectivePermissions || {})) {
      if (!entry || !entry.matchedNode) continue
      if (isNodeExpired(entry.expiresAt, nowTs)) continue
      const specificity = matchNodeSpecificity(entry.matchedNode, code)
      if (specificity === null) continue
      const candidate: EditorCandidate = {
        node: entry.matchedNode,
        value: entry.allowed,
        weight: entry.weight,
        specificity,
        source: 'inherited',
        sourceGroupKey: entry.sourceGroupKey || detail.key,
        sourceGroupName: entry.sourceGroupName || detail.name || detail.key,
      }
      const existing = bestByCode.get(code)
      if (!existing || compareCandidates(candidate, existing.candidate) > 0) {
        bestByCode.set(code, { candidate, entry })
      }
    }
  }

  const result: Record<string, EffectivePermissionEntry> = {}
  for (const [code, best] of bestByCode.entries()) {
    result[code] = best.entry
  }
  return result
}

/** 从服务端有效权限中提取继承基线；本组自身胜出时不作为继承依据（结果被本组遮蔽）。 */
function inheritedCandidate(code: string, ctx: EditorEvaluationContext): EditorCandidate | null {
  const entry = ctx.inheritedEffective ? ctx.inheritedEffective[code] : ctx.effective[code]
  if (!entry) return null
  if (!entry.matchedNode) return null
  if (!ctx.inheritedEffective && entry.sourceGroupKey && entry.sourceGroupKey === ctx.ownGroupKey) return null
  const specificity = matchNodeSpecificity(entry.matchedNode, code)
  if (specificity === null) return null
  return {
    node: entry.matchedNode,
    value: entry.allowed,
    weight: entry.weight,
    specificity,
    source: 'inherited',
    sourceGroupKey: entry.sourceGroupKey || '',
    sourceGroupName: entry.sourceGroupName || entry.sourceGroupKey || '',
  }
}

/** 构造一条本组精确规则候选（用于可覆盖性推演）。 */
function exactLocalCandidate(code: string, value: boolean, weight: number): EditorCandidate {
  return {
    node: code,
    value,
    weight,
    specificity: 1000,
    source: 'local',
    sourceGroupKey: '',
    sourceGroupName: '',
  }
}

/** 计算某个权限码在编辑中快照下的有效状态。 */
export function evaluateEditorItem(code: string, ctx: EditorEvaluationContext): EditorItemState {
  const nowTs = ctx.nowTs ?? Date.now()
  const localCandidates = collectLocalCandidates(code, ctx, { includeExpired: false })
  const inherited = inheritedCandidate(code, ctx)
  const localBest = pickBest(localCandidates)
  const winner = pickBest([...(localBest ? [localBest] : []), ...(inherited ? [inherited] : [])])
  const allowed = winner ? winner.value : false

  const counterCandidate = exactLocalCandidate(code, !allowed, ctx.groupWeight)
  const overridable = winner ? compareCandidates(counterCandidate, winner) > 0 : true

  const expiredRuleCount = ctx.localNodes.filter(
    (rule) =>
      isEmptyContexts(rule.contexts) &&
      isNodeExpired(rule.expiresAt, nowTs) &&
      matchNodeSpecificity(rule.node, code) !== null,
  ).length

  return {
    allowed,
    source: winner ? winner.source : 'none',
    matchedNode: winner ? winner.node : null,
    sourceGroupKey: winner ? winner.sourceGroupKey : '',
    sourceGroupName: winner ? winner.sourceGroupName : '',
    overridable,
    blocker: overridable ? null : winner,
    hasLocalRule: localBest !== null,
    expiredOnly: localBest === null && inherited === null && expiredRuleCount > 0,
  }
}

/**
 * 规划简易模式下的勾选动作。
 *
 * 取消勾选时优先删除本组 allow；若删除后仍会被通配符或继承规则放行，则改写为显式拒绝；
 * 若更高权重的显式规则会挡住该拒绝，则报告为不可操作。
 */
export function planSimpleToggle(
  code: string,
  wantChecked: boolean,
  ctx: EditorEvaluationContext,
): SimpleTogglePlan {
  const state = evaluateEditorItem(code, ctx)
  const exactLocal = ctx.localNodes.find((rule) => rule.node === code && isEmptyContexts(rule.contexts))
  const wildcardLocalAllow = collectLocalCandidates(code, ctx, { includeExpired: false }).some(
    (candidate) => candidate.value && candidate.node !== code,
  )
  const inherited = inheritedCandidate(code, ctx)
  const maskedByOwnGroup = (() => {
    if (ctx.inheritedEffective !== undefined) return false
    const entry = ctx.effective[code]
    if (!entry || !entry.matchedNode) return false
    return Boolean(entry.sourceGroupKey) && entry.sourceGroupKey === ctx.ownGroupKey && entry.allowed
  })()

  if (wantChecked) {
    const withoutLocalDeny = exactLocal && !exactLocal.value
    const target = withoutLocalDeny
      ? evaluateEditorItem(code, {
          ...ctx,
          localNodes: applySimpleToggle(ctx.localNodes, code, {
            action: 'remove-local-deny',
            reason: '',
            blocker: null,
          }),
        })
      : state
    if (target.allowed) {
      return { action: withoutLocalDeny ? 'remove-local-deny' : 'none', reason: '', blocker: null }
    }
    if (!target.overridable) {
      return {
        action: 'blocked',
        reason: 'blockedByHigherRule',
        blocker: target.blocker,
      }
    }
    return { action: 'set-local-allow', reason: '', blocker: null }
  }

  if (!state.allowed) {
    return { action: 'none', reason: '', blocker: null }
  }

  if (!state.overridable) {
    return {
      action: 'blocked',
      reason: 'blockedByInheritedDeny',
      blocker: state.blocker,
    }
  }

  const stillAllowedAfterRemoval = wildcardLocalAllow || Boolean(inherited && inherited.value) || maskedByOwnGroup
  if (exactLocal && exactLocal.value && !stillAllowedAfterRemoval) {
    return { action: 'remove-local-allow', reason: '', blocker: null }
  }
  return { action: 'set-local-deny', reason: '', blocker: null }
}

/** 应用简易模式勾选动作，返回新的节点数组（不修改入参）。 */
export function applySimpleToggle(
  nodes: PermissionNodeItem[],
  code: string,
  plan: SimpleTogglePlan,
): PermissionNodeItem[] {
  const withoutExact = nodes.filter((rule) => !(rule.node === code && isEmptyContexts(rule.contexts)))
  switch (plan.action) {
    case 'set-local-allow':
      return [...withoutExact, { node: code, value: true, contexts: {}, expiresAt: null, remark: '' }]
    case 'set-local-deny':
      return [...withoutExact, { node: code, value: false, contexts: {}, expiresAt: null, remark: '' }]
    case 'remove-local-allow':
    case 'remove-local-deny':
      return withoutExact
    default:
      return nodes
  }
}

/**
 * 生成节点差量补丁。
 *
 * 仅提交新增或真正被修改的节点，未改动的历史记录（含已过期记录）不会被重新提交，
 * 避免后端因过期时间早于当前时间而拒绝与本此编辑无关的保存。
 */
export function buildNodeDelta(
  initial: PermissionNodeItem[],
  current: PermissionNodeItem[],
  nowTs: number = Date.now(),
): NodeDelta {
  const initialMap = new Map<string, PermissionNodeItem>()
  for (const rule of initial) {
    const key = nodeRuleKey(rule.node, rule.contexts)
    if (!initialMap.has(key)) initialMap.set(key, rule)
  }
  const currentKeys = new Set<string>()
  const upsert: NodeDelta['upsert'] = []
  const blocked: PermissionNodeItem[] = []

  for (const rule of current) {
    const key = nodeRuleKey(rule.node, rule.contexts)
    if (currentKeys.has(key)) continue
    currentKeys.add(key)
    const before = initialMap.get(key)
    if (!before) {
      if (isNodeExpired(rule.expiresAt, nowTs)) {
        blocked.push(rule)
        continue
      }
      upsert.push({
        node: rule.node,
        value: rule.value,
        contexts: rule.contexts || {},
        expiresAt: rule.expiresAt || null,
        remark: rule.remark || '',
      })
      continue
    }
    const changed =
      before.value !== rule.value ||
      (before.expiresAt || null) !== (rule.expiresAt || null) ||
      (before.remark || '') !== (rule.remark || '')
    if (!changed) continue
    if (isNodeExpired(before.expiresAt, nowTs)) {
      blocked.push(rule)
      continue
    }
    upsert.push({
      node: rule.node,
      value: rule.value,
      contexts: rule.contexts || {},
      expiresAt: rule.expiresAt || null,
      remark: rule.remark || '',
    })
  }

  const remove: NodeDelta['remove'] = []
  for (const rule of initial) {
    const key = nodeRuleKey(rule.node, rule.contexts)
    if (currentKeys.has(key)) continue
    if (typeof rule.id === 'number') {
      remove.push({ id: rule.id })
    } else {
      remove.push({ node: rule.node, contexts: rule.contexts || {} })
    }
  }

  return { upsert, remove, blocked }
}

/** 判断差量补丁是否为空。 */
export function isNodeDeltaEmpty(delta: NodeDelta): boolean {
  return delta.upsert.length === 0 && delta.remove.length === 0 && delta.blocked.length === 0
}

/**
 * 顺序执行多步写操作，任一失败时按相反顺序回滚已提交的步骤。
 *
 * 后端尚无聚合更新端点，本函数保证多步保存不会残留部分授权变更；
 * 回滚本身失败时把已提交步骤名称回传给调用方，便于明确告知用户。
 */
export async function runStepsWithRollback(
  steps: Array<{ name: string; apply: () => Promise<unknown>; revert: () => Promise<unknown> }>,
): Promise<{ ok: true } | { ok: false; failedStep: string; error: unknown; rollbackFailedSteps: string[] }> {
  const applied: Array<{ name: string; revert: () => Promise<unknown> }> = []
  for (const step of steps) {
    try {
      await step.apply()
      applied.push({ name: step.name, revert: step.revert })
    } catch (error) {
      const rollbackFailedSteps: string[] = []
      for (const done of [...applied].reverse()) {
        try {
          await done.revert()
        } catch {
          rollbackFailedSteps.push(done.name)
        }
      }
      return { ok: false, failedStep: step.name, error, rollbackFailedSteps }
    }
  }
  return { ok: true }
}
