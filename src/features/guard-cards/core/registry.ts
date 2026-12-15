import type { GuardCardDefinition, GuardCardStep } from './types'
import { clusterGuardCards } from '@/modules/cluster/guardCards'
import { agentGuardCards } from '@/modules/agent/guardCards'
import { nodeGuardCards } from '@/modules/node/guardCards'
import { runtimeGuardCards } from '@/modules/runtime/guardCards'

function freezeStep(step: GuardCardStep): GuardCardStep {
  return Object.freeze({
    id: step.id,
    labelKey: step.labelKey,
    blocks: Object.freeze([...step.blocks]) as GuardCardStep['blocks'],
  })
}

/** 规范化并冻结单个 Guard 卡片定义。 */
export function defineGuardCard(def: GuardCardDefinition): GuardCardDefinition {
  const kind = String(def.kind || '').trim()
  if (!kind) {
    throw new Error('Guard card kind must not be empty')
  }
  return Object.freeze({
    ...def,
    kind,
    icon: String(def.icon || 'mdi-shield-alert-outline').trim(),
    confirmLabelKey: String(def.confirmLabelKey || 'common.actions.confirm').trim(),
    steps: Object.freeze((def.steps || []).map(freezeStep)) as GuardCardStep[],
  })
}

/** 根据显式卡片列表构建只读注册表，重复注册同 kind 立即抛错。 */
export function createGuardCardRegistry(
  defs: readonly GuardCardDefinition[],
): ReadonlyMap<string, GuardCardDefinition> {
  const registry = new Map<string, GuardCardDefinition>()
  for (const raw of defs) {
    const def = defineGuardCard(raw)
    if (registry.has(def.kind)) {
      throw new Error(`Duplicate guard card registration for kind "${def.kind}"`)
    }
    registry.set(def.kind, def)
  }
  return Object.freeze(registry)
}

export const guardCardRegistry = createGuardCardRegistry([
  ...clusterGuardCards,
  ...agentGuardCards,
  ...nodeGuardCards,
  ...runtimeGuardCards,
])

/** 按 kindId 查询已注册的 Guard 卡片定义；未注册返回 undefined。 */
export function getGuardCard(kindId?: string): GuardCardDefinition | undefined {
  if (!kindId) return undefined
  return guardCardRegistry.get(kindId)
}
