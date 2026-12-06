import { describe, expect, it, vi } from 'vitest'
import {
  applySimpleToggle,
  buildInheritedEffectivePermissions,
  buildNodeDelta,
  contextKey,
  evaluateEditorItem,
  isNodeDeltaEmpty,
  isEmptyContexts,
  isNodeExpired,
  nodeRuleKey,
  planSimpleToggle,
  runStepsWithRollback,
} from '@/shared/auth/permissionEditor'
import type { EditorEvaluationContext } from '@/shared/auth/permissionEditor'
import type { EffectivePermissionEntry, GroupInheritanceLink, PermissionGroupDetail, PermissionNodeItem } from '@/types/permission'

const NOW = Date.parse('2026-11-29T00:00:00Z')
const PAST = '2026-11-01T00:00:00Z'
const FUTURE = '2026-12-31T00:00:00Z'

/** 构造节点规则。 */
function rule(
  node: string,
  value: boolean,
  extra: Partial<PermissionNodeItem> = {},
): PermissionNodeItem {
  return { node, value, contexts: {}, expiresAt: null, remark: '', ...extra }
}

/** 构造服务端有效权限条目。 */
function effective(
  code: string,
  entry: Partial<EffectivePermissionEntry> & { allowed: boolean; matchedNode: string },
): Record<string, EffectivePermissionEntry> {
  return {
    [code]: {
      value: entry.allowed,
      reason: 'group',
      sourceGroupKey: 'parent',
      sourceGroupName: 'Parent',
      weight: 100,
      inheritanceChain: ['parent'],
      ...entry,
    },
  }
}

/** 构造评估上下文。 */
function context(overrides: Partial<EditorEvaluationContext> = {}): EditorEvaluationContext {
  return {
    groupWeight: 100,
    localNodes: [],
    effective: {},
    ownGroupKey: 'own',
    nowTs: NOW,
    ...overrides,
  }
}

describe('isNodeExpired', () => {
  it('treats empty and unparsable expiry as permanent', () => {
    expect(isNodeExpired(null, NOW)).toBe(false)
    expect(isNodeExpired(undefined, NOW)).toBe(false)
    expect(isNodeExpired('', NOW)).toBe(false)
    expect(isNodeExpired('not-a-date', NOW)).toBe(false)
  })

  it('expires at the boundary and distinguishes past from future', () => {
    expect(isNodeExpired(PAST, NOW)).toBe(true)
    expect(isNodeExpired(new Date(NOW).toISOString(), NOW)).toBe(true)
    expect(isNodeExpired(FUTURE, NOW)).toBe(false)
  })
})

describe('isEmptyContexts / nodeRuleKey', () => {
  it('treats missing and empty contexts as global rules', () => {
    expect(isEmptyContexts(undefined)).toBe(true)
    expect(isEmptyContexts({})).toBe(true)
    expect(isEmptyContexts({ node_group: '5' })).toBe(false)
  })

  it('keys rules by node and normalized contexts regardless of key order', () => {
    expect(nodeRuleKey('node.file.read', { node_group: '5', project: '7' })).toBe(
      nodeRuleKey('node.file.read', { project: '7', node_group: '5' }),
    )
    expect(nodeRuleKey('node.file.read', {})).not.toBe(nodeRuleKey('node.file.write', {}))
    expect(nodeRuleKey('node.file.read', { node_group: '5' })).not.toBe(nodeRuleKey('node.file.read', {}))
  })
})

describe('evaluateEditorItem', () => {
  it('reports default deny when nothing matches', () => {
    const state = evaluateEditorItem('node.file.read', context())

    expect(state.allowed).toBe(false)
    expect(state.source).toBe('none')
    expect(state.matchedNode).toBeNull()
    expect(state.overridable).toBe(true)
    expect(state.hasLocalRule).toBe(false)
    expect(state.expiredOnly).toBe(false)
  })

  it('lets an exact local allow win over a local wildcard allow', () => {
    const state = evaluateEditorItem(
      'node.file.read',
      context({ localNodes: [rule('node.*', true), rule('node.file.*', true), rule('node.file.read', true)] }),
    )

    expect(state.allowed).toBe(true)
    expect(state.source).toBe('local')
    expect(state.matchedNode).toBe('node.file.read')
    expect(state.hasLocalRule).toBe(true)
  })

  it('applies deny priority on equal weight and specificity', () => {
    const duelAllowFirst = evaluateEditorItem(
      'node.file.read',
      context({ localNodes: [rule('node.file.read', true), rule('node.file.read', false)] }),
    )
    const duelDenyFirst = evaluateEditorItem(
      'node.file.read',
      context({ localNodes: [rule('node.file.read', false), rule('node.file.read', true)] }),
    )

    expect(duelAllowFirst.allowed).toBe(false)
    expect(duelDenyFirst.allowed).toBe(false)
  })

  it('lets a higher-weight inherited deny beat a local allow and blocks overriding it', () => {
    const state = evaluateEditorItem(
      'node.file.write',
      context({
        groupWeight: 100,
        localNodes: [rule('node.file.write', true)],
        effective: effective('node.file.write', {
          allowed: false,
          matchedNode: 'node.file.write',
          weight: 200,
          sourceGroupKey: 'parent',
          sourceGroupName: 'Parent',
        }),
      }),
    )

    expect(state.allowed).toBe(false)
    expect(state.source).toBe('inherited')
    expect(state.overridable).toBe(false)
    expect(state.blocker?.weight).toBe(200)
    expect(state.blocker?.value).toBe(false)
  })

  it('lets a local deny override a lower-weight inherited allow', () => {
    const state = evaluateEditorItem(
      'node.file.write',
      context({
        groupWeight: 300,
        localNodes: [rule('node.file.write', false)],
        effective: effective('node.file.write', {
          allowed: true,
          matchedNode: 'node.*',
          weight: 100,
          sourceGroupKey: 'parent',
        }),
      }),
    )

    expect(state.allowed).toBe(false)
    expect(state.source).toBe('local')
    // 命中规则就是本组自己的拒绝，界面通过删改本组规则生效，而不是叠加反向规则。
    expect(state.overridable).toBe(false)
    expect(state.blocker?.value).toBe(false)
    expect(state.blocker?.source).toBe('local')
  })

  it('ignores expired local rules and flags them as expired-only', () => {
    const state = evaluateEditorItem(
      'node.file.read',
      context({ localNodes: [rule('node.file.read', true, { expiresAt: PAST })] }),
    )

    expect(state.allowed).toBe(false)
    expect(state.hasLocalRule).toBe(false)
    expect(state.expiredOnly).toBe(true)
  })

  it('treats the persisted winner from the same group as local, not inherited', () => {
    const state = evaluateEditorItem(
      'node.file.read',
      context({
        effective: effective('node.file.read', {
          allowed: true,
          matchedNode: 'node.file.read',
          sourceGroupKey: 'own',
          sourceGroupName: 'Own',
        }),
      }),
    )

    expect(state.source).toBe('none')
    expect(state.allowed).toBe(false)
  })
})

describe('planSimpleToggle', () => {
  it('writes a local allow when nothing grants the code', () => {
    const plan = planSimpleToggle('node.file.read', true, context())

    expect(plan).toMatchObject({ action: 'set-local-allow', reason: '', blocker: null })
  })

  it('keeps inherited-only grants untouched when re-checking them', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      true,
      context({
        effective: effective('node.file.read', { allowed: true, matchedNode: 'node.*', sourceGroupKey: 'parent' }),
      }),
    )

    expect(plan.action).toBe('none')
  })

  it('removes a redundant local allow when nothing else grants the code', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      false,
      context({ localNodes: [rule('node.file.read', true)] }),
    )

    expect(plan.action).toBe('remove-local-allow')
  })

  it('writes an explicit local deny when a wildcard would keep granting', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      false,
      context({ localNodes: [rule('node.*', true), rule('node.file.read', true)] }),
    )

    expect(plan.action).toBe('set-local-deny')
  })

  it('writes an explicit local deny when an inherited allow would keep granting', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      false,
      context({
        effective: effective('node.file.read', { allowed: true, matchedNode: 'node.*', sourceGroupKey: 'parent' }),
      }),
    )

    expect(plan.action).toBe('set-local-deny')
  })

  it('does nothing when the item is already denied', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      false,
      context({
        groupWeight: 100,
        localNodes: [rule('node.file.read', true)],
        effective: effective('node.file.read', {
          allowed: false,
          matchedNode: 'node.file.read',
          weight: 400,
          sourceGroupKey: 'parent',
        }),
      }),
    )

    expect(plan.action).toBe('none')
  })

  it('reports the blocker when a higher-weight inherited allow cannot be denied locally', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      false,
      context({
        groupWeight: 100,
        effective: effective('node.file.read', {
          allowed: true,
          matchedNode: 'node.file.read',
          weight: 400,
          sourceGroupKey: 'parent',
        }),
      }),
    )

    expect(plan.action).toBe('blocked')
    expect(plan.reason).toBe('blockedByInheritedDeny')
    expect(plan.blocker?.weight).toBe(400)
  })

  it('blocks granting when a higher-weight deny wins', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      true,
      context({
        groupWeight: 100,
        effective: effective('node.file.read', {
          allowed: false,
          matchedNode: 'node.file.read',
          weight: 400,
          sourceGroupKey: 'parent',
        }),
      }),
    )

    expect(plan).toMatchObject({ action: 'blocked', reason: 'blockedByHigherRule' })
  })

  it('flips an existing local deny into an allow when nothing else grants the code', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      true,
      context({ localNodes: [rule('node.file.read', false)] }),
    )

    expect(plan.action).toBe('set-local-allow')
  })

  it('drops an existing local deny when a wildcard still grants the code', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      true,
      context({ localNodes: [rule('node.*', true), rule('node.file.read', false)] }),
    )

    expect(plan.action).toBe('remove-local-deny')
    expect(
      applySimpleToggle([rule('node.*', true), rule('node.file.read', false)], 'node.file.read', plan),
    ).toEqual([rule('node.*', true)])
  })

  it('reports a higher-weight deny instead of touching a local deny that cannot win', () => {
    const plan = planSimpleToggle(
      'node.file.read',
      true,
      context({
        groupWeight: 100,
        localNodes: [rule('node.file.read', false)],
        effective: effective('node.file.read', {
          allowed: false,
          matchedNode: 'node.file.read',
          weight: 400,
          sourceGroupKey: 'parent',
        }),
      }),
    )

    expect(plan).toMatchObject({ action: 'blocked', reason: 'blockedByHigherRule' })
  })
})

describe('applySimpleToggle', () => {
  it('replaces the global exact rule and keeps wildcard and scoped rows untouched', () => {
    const scoped = rule('node.file.read', false, { id: 9, contexts: { node_group: '5' }, expiresAt: PAST })
    const nodes = [rule('node.*', true), rule('node.file.read', true, { id: 1 }), scoped]

    const next = applySimpleToggle(nodes, 'node.file.read', {
      action: 'set-local-deny',
      reason: '',
      blocker: null,
    })

    expect(next).toEqual([
      rule('node.*', true),
      scoped,
      { node: 'node.file.read', value: false, contexts: {}, expiresAt: null, remark: '' },
    ])
    expect(nodes[1].value).toBe(true)
  })

  it('leaves the node list untouched for no-op plans', () => {
    const nodes = [rule('node.*', true)]

    const next = applySimpleToggle(nodes, 'node.file.read', { action: 'none', reason: '', blocker: null })

    expect(next).toBe(nodes)
  })
})

describe('buildNodeDelta', () => {
  it('produces no delta when nothing changed, including expired history', () => {
    const initial = [
      rule('node.file.read', true, { id: 1 }),
      rule('node.file.write', true, { id: 2, expiresAt: PAST }),
    ]
    const current = initial.map((item) => ({ ...item }))

    const delta = buildNodeDelta(initial, current, NOW)

    expect(delta).toEqual({ upsert: [], remove: [], blocked: [] })
    expect(isNodeDeltaEmpty(delta)).toBe(true)
  })

  it('upserts new valid rows and blocks new expired rows', () => {
    const delta = buildNodeDelta(
      [],
      [rule('node.file.read', true), rule('node.file.write', true, { expiresAt: PAST })],
      NOW,
    )

    expect(delta.upsert).toEqual([{ node: 'node.file.read', value: true, contexts: {}, expiresAt: null, remark: '' }])
    expect(delta.blocked).toEqual([rule('node.file.write', true, { expiresAt: PAST })])
    expect(isNodeDeltaEmpty(delta)).toBe(false)
  })

  it('blocks edits of expired rows instead of resubmitting past timestamps', () => {
    const initial = [rule('node.file.read', true, { id: 1, expiresAt: PAST })]
    const current = [{ ...initial[0], value: false }]

    const delta = buildNodeDelta(initial, current, NOW)

    expect(delta.upsert).toEqual([])
    expect(delta.blocked).toHaveLength(1)
  })

  it('removes rows by id when available and by node + contexts otherwise', () => {
    const initial = [
      rule('node.file.read', true, { id: 3 }),
      rule('node.file.write', true, { contexts: { node_group: '5' } }),
    ]

    const delta = buildNodeDelta(initial, [], NOW)

    expect(delta.remove).toEqual([{ id: 3 }, { node: 'node.file.write', contexts: { node_group: '5' } }])
  })

  it('treats the same node in different contexts as distinct rows', () => {
    const initial = [rule('node.file.read', true, { id: 1, contexts: {} })]
    const current = [
      rule('node.file.read', true, { id: 1, contexts: {} }),
      rule('node.file.read', true, { contexts: { node_group: '5' } }),
    ]

    const delta = buildNodeDelta(initial, current, NOW)

    expect(delta.upsert).toEqual([
      { node: 'node.file.read', value: true, contexts: { node_group: '5' }, expiresAt: null, remark: '' },
    ])
    expect(delta.remove).toEqual([])
  })

  it('preserves future expiry and remark when upserting a changed row', () => {
    const initial = [rule('node.file.read', true, { id: 1, remark: 'old' })]
    const current = [{ ...initial[0], remark: 'new', expiresAt: FUTURE }]

    const delta = buildNodeDelta(initial, current, NOW)

    expect(delta.upsert).toEqual([
      { node: 'node.file.read', value: true, contexts: {}, expiresAt: FUTURE, remark: 'new' },
    ])
  })
})

describe('runStepsWithRollback', () => {
  it('applies every step in order when all succeed', async () => {
    const order: string[] = []
    const result = await runStepsWithRollback([
      { name: 'parents', apply: async () => { order.push('parents') }, revert: async () => { order.push('undo-parents') } },
      { name: 'nodes', apply: async () => { order.push('nodes') }, revert: async () => { order.push('undo-nodes') } },
    ])

    expect(result).toEqual({ ok: true })
    expect(order).toEqual(['parents', 'nodes'])
  })

  it('reverts applied steps in reverse order when a later step fails', async () => {
    const order: string[] = []
    const failure = new Error('boom')
    const result = await runStepsWithRollback([
      { name: 'parents', apply: async () => { order.push('parents') }, revert: async () => { order.push('undo-parents') } },
      { name: 'nodes', apply: async () => { order.push('nodes') }, revert: async () => { order.push('undo-nodes') } },
      { name: 'basic', apply: async () => { throw failure }, revert: async () => { order.push('undo-basic') } },
    ])

    expect(result).toEqual({ ok: false, failedStep: 'basic', error: failure, rollbackFailedSteps: [] })
    expect(order).toEqual(['parents', 'nodes', 'undo-nodes', 'undo-parents'])
  })

  it('reports steps whose rollback also failed', async () => {
    const onRollbackFail = vi.fn()
    const result = await runStepsWithRollback([
      {
        name: 'parents',
        apply: async () => undefined,
        revert: async () => {
          onRollbackFail('parents')
          throw new Error('revert failed')
        },
      },
      {
        name: 'nodes',
        apply: async () => undefined,
        revert: async () => undefined,
      },
      {
        name: 'basic',
        apply: async () => {
          throw new Error('boom')
        },
        revert: async () => undefined,
      },
    ])

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.failedStep).toBe('basic')
    expect(result.rollbackFailedSteps).toEqual(['parents'])
    expect(onRollbackFail).toHaveBeenCalledOnce()
  })
})

describe('buildInheritedEffectivePermissions & live inherited evaluation', () => {
  function makeGroupDetail(overrides: Partial<PermissionGroupDetail>): PermissionGroupDetail {
    return {
      id: 1,
      key: 'ops',
      name: 'Ops',
      weight: 100,
      builtin: false,
      disable: false,
      revision: 1,
      memberCount: 0,
      nodeCount: 0,
      parents: [],
      parentLinks: [],
      nodes: [],
      effectivePermissions: {},
      ...overrides,
    }
  }

  it('aggregates active global parents in create mode, skipping disabled/expired/scoped parents', () => {
    const links: GroupInheritanceLink[] = [
      { parentId: 1, contexts: {}, expiresAt: null },
      { parentId: 2, contexts: {}, expiresAt: PAST },
      { parentId: 3, contexts: { node_group: 'prod' }, expiresAt: null },
      { parentId: 4, contexts: {}, expiresAt: FUTURE },
    ]
    const details: Record<number, PermissionGroupDetail> = {
      1: makeGroupDetail({
        id: 1,
        key: 'base',
        effectivePermissions: {
          ...effective('node.file.read', { allowed: true, matchedNode: 'node.*.read', weight: 100, sourceGroupKey: 'base' }),
          ...effective('node.terminal.connect', { allowed: false, matchedNode: 'node.terminal.connect', weight: 200, sourceGroupKey: 'base' }),
        },
      }),
      2: makeGroupDetail({
        id: 2,
        key: 'expired_parent',
        effectivePermissions: effective('node.power.manage', { allowed: true, matchedNode: 'node.power.manage', weight: 300, sourceGroupKey: 'expired_parent' }),
      }),
      3: makeGroupDetail({
        id: 3,
        key: 'scoped_parent',
        effectivePermissions: effective('node.file.write', { allowed: true, matchedNode: 'node.file.write', weight: 300, sourceGroupKey: 'scoped_parent' }),
      }),
      4: makeGroupDetail({
        id: 4,
        key: 'disabled_parent',
        disable: true,
        effectivePermissions: effective('node.exec', { allowed: true, matchedNode: 'node.exec', weight: 400, sourceGroupKey: 'disabled_parent' }),
      }),
    }

    const aggregated = buildInheritedEffectivePermissions(links, details, NOW)
    expect(Object.keys(aggregated).sort()).toEqual(['node.file.read', 'node.terminal.connect'])

    const ctx = context({
      ownGroupKey: '',
      groupWeight: 100,
      effective: {},
      inheritedEffective: aggregated,
    })
    expect(evaluateEditorItem('node.file.read', ctx)).toMatchObject({
      allowed: true,
      source: 'inherited',
      sourceGroupKey: 'base',
      overridable: true,
    })
    expect(evaluateEditorItem('node.terminal.connect', ctx)).toMatchObject({
      allowed: false,
      source: 'inherited',
      overridable: false,
    })
  })

  it('respects weight and deny-first across multiple active parents and exposes shadowed parent allow on toggle', () => {
    const links: GroupInheritanceLink[] = [
      { parentId: 1, contexts: {}, expiresAt: null },
      { parentId: 2, contexts: {}, expiresAt: null },
    ]
    const details: Record<number, PermissionGroupDetail> = {
      1: makeGroupDetail({
        id: 1,
        key: 'allow_ops',
        effectivePermissions: effective('node.file.read', {
          allowed: true,
          matchedNode: 'node.file.read',
          weight: 100,
          sourceGroupKey: 'allow_ops',
        }),
      }),
      2: makeGroupDetail({
        id: 2,
        key: 'deny_sec',
        effectivePermissions: effective('node.file.read', {
          allowed: false,
          matchedNode: 'node.file.read',
          weight: 100,
          sourceGroupKey: 'deny_sec',
        }),
      }),
    }
    const aggregated = buildInheritedEffectivePermissions(links, details, NOW)
    expect(aggregated['node.file.read'].allowed).toBe(false)
    expect(aggregated['node.file.read'].sourceGroupKey).toBe('deny_sec')

    // Own group previously shadowed an allow from parent 1: unchecking should plan set-local-deny, whereas empty parent plans remove-local-allow
    const allowOnlyAgg = buildInheritedEffectivePermissions([links[0]], details, NOW)
    const planWithParent = planSimpleToggle(
      'node.file.read',
      false,
      context({
        ownGroupKey: 'own',
        groupWeight: 200,
        localNodes: [rule('node.file.read', true)],
        effective: effective('node.file.read', { allowed: true, matchedNode: 'node.file.read', weight: 200, sourceGroupKey: 'own' }),
        inheritedEffective: allowOnlyAgg,
      }),
    )
    expect(planWithParent.action).toBe('set-local-deny')

    const planWithoutParent = planSimpleToggle(
      'node.file.read',
      false,
      context({
        ownGroupKey: 'own',
        groupWeight: 200,
        localNodes: [rule('node.file.read', true)],
        effective: effective('node.file.read', { allowed: true, matchedNode: 'node.file.read', weight: 200, sourceGroupKey: 'own' }),
        inheritedEffective: {},
      }),
    )
    expect(planWithoutParent.action).toBe('remove-local-allow')
    expect(contextKey({ b: '2', a: '1' })).toBe(contextKey({ a: '1', b: '2' }))
  })

  it('skips expired effective entries reported by a parent group once nowTs passes expiry', () => {
    const links: GroupInheritanceLink[] = [{ parentId: 1, contexts: {}, expiresAt: null }]
    const details: Record<number, PermissionGroupDetail> = {
      1: makeGroupDetail({
        id: 1,
        key: 'temp_parent',
        effectivePermissions: effective('node.file.read', {
          allowed: true,
          matchedNode: 'node.file.read',
          weight: 200,
          sourceGroupKey: 'temp_parent',
          expiresAt: PAST,
        }),
      }),
    }
    const aggregated = buildInheritedEffectivePermissions(links, details, NOW)
    expect(aggregated['node.file.read']).toBeUndefined()
  })
})
