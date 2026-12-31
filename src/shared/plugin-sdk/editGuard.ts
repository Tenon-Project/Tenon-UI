/**
 * 插件编辑态与提交态保护注册表。
 *
 * 目标：
 * - 普通升级时，无未保存输入的页面自动切换新版；
 * - 有未保存输入时保留当前页面，提示用户保存或明确放弃后再切换（取消或保存失败保留输入）；
 * - 提交期间等待结果不重复发送，无法确认状态时先提示，避免强制刷新；
 * - 若新版接口不兼容，阻止旧页面继续提交并保留可供用户取回的输入快照。
 */
import { computed, onUnmounted, reactive, type ComputedRef } from 'vue'

export type SubmitOutcome = 'succeeded' | 'failed' | 'unknown'

export interface DirtyRegistrationOptions {
  label?: string
  onSave?: () => Promise<boolean>
  onDiscard?: () => void
  getRecoverySnapshot?: () => unknown
}

export interface PendingPluginUpdate {
  pluginId: string
  version: string
  buildHash: string
  apiCompatVersion: string
  incompatible: boolean
  reason: string
  detectedAt: number
  awaitingSubmit: boolean
  submitStatusUnknown: boolean
  recoverySnapshot: unknown | null
}

interface ActiveGuardEntry {
  guardId: string
  pluginId: string
  dirty: boolean
  label: string
  submittingIds: Set<string>
  lastSubmitUnknown: boolean
  onSave?: () => Promise<boolean>
  onDiscard?: () => void
  getRecoverySnapshot?: () => unknown
}

let nextGuardSeq = 1
let nextSubmitSeq = 1

const activeGuards = new Map<string, ActiveGuardEntry>()
const incompatibleBlockedPlugins = reactive<Record<string, boolean>>({})
const pendingUpdates = reactive<Record<string, PendingPluginUpdate>>({})
const updateWaiters = new Map<string, Array<() => void>>()

function guardsForPlugin(pluginId: string): ActiveGuardEntry[] {
  const list: ActiveGuardEntry[] = []
  for (const entry of activeGuards.values()) {
    if (entry.pluginId === pluginId) list.push(entry)
  }
  return list
}

export function isPluginDirty(pluginId: string): boolean {
  return guardsForPlugin(pluginId).some((entry) => entry.dirty)
}

export function isPluginSubmitting(pluginId: string): boolean {
  return guardsForPlugin(pluginId).some((entry) => entry.submittingIds.size > 0)
}

export function hasUnknownSubmitOutcome(pluginId: string): boolean {
  return guardsForPlugin(pluginId).some((entry) => entry.lastSubmitUnknown)
}

export function isPluginSubmissionBlocked(pluginId: string): boolean {
  return Boolean(incompatibleBlockedPlugins[pluginId])
}

export function collectPluginRecoverySnapshot(pluginId: string): unknown | null {
  const snapshots: Array<{ label: string; data: unknown }> = []
  for (const entry of guardsForPlugin(pluginId)) {
    if (!entry.getRecoverySnapshot) continue
    try {
      const data = entry.getRecoverySnapshot()
      if (data !== undefined && data !== null) {
        snapshots.push({ label: entry.label || entry.pluginId, data })
      }
    } catch {
      // 忽略快照采集异常，避免阻塞更新保护流程
    }
  }
  if (snapshots.length === 0) return null
  return snapshots.length === 1 ? snapshots[0].data : snapshots
}

export function getPendingPluginUpdate(pluginId: string): PendingPluginUpdate | null {
  return pendingUpdates[pluginId] ?? null
}

export function listPendingPluginUpdates(): PendingPluginUpdate[] {
  return Object.values(pendingUpdates)
}

export function registerPendingPluginUpdate(
  update: Omit<PendingPluginUpdate, 'awaitingSubmit' | 'submitStatusUnknown' | 'recoverySnapshot'>,
  onReadyToApply: () => void,
): 'apply_now' | 'deferred' {
  const { pluginId, incompatible } = update
  if (incompatible) {
    incompatibleBlockedPlugins[pluginId] = true
  }

  const submitting = isPluginSubmitting(pluginId)
  const unknownOutcome = hasUnknownSubmitOutcome(pluginId)
  const dirty = isPluginDirty(pluginId)

  if (!submitting && !unknownOutcome && !dirty) {
    delete pendingUpdates[pluginId]
    delete incompatibleBlockedPlugins[pluginId]
    return 'apply_now'
  }

  pendingUpdates[pluginId] = {
    ...update,
    awaitingSubmit: submitting,
    submitStatusUnknown: unknownOutcome,
    recoverySnapshot: collectPluginRecoverySnapshot(pluginId),
  }
  const waiters = updateWaiters.get(pluginId) || []
  waiters.push(onReadyToApply)
  updateWaiters.set(pluginId, waiters)
  return 'deferred'
}

function flushUpdateWaiters(pluginId: string): void {
  const waiters = updateWaiters.get(pluginId) || []
  updateWaiters.delete(pluginId)
  delete pendingUpdates[pluginId]
  delete incompatibleBlockedPlugins[pluginId]
  for (const fn of waiters) {
    try {
      fn()
    } catch {
      // 忽略单个回调异常
    }
  }
}

/**
 * 用户在未保存更新提示条上的明确决策处理：
 * - save_and_update：调用插件 onSave；仅在全部保存成功且非不兼容态时切换新版；保存失败保留输入。
 * - discard_and_update：显式放弃输入并切换新版。
 * - cancel：保留当前页面与全部未保存输入。
 */
export async function resolvePendingPluginUpdate(
  pluginId: string,
  action: 'save_and_update' | 'discard_and_update' | 'cancel',
): Promise<{ applied: boolean; reason?: string }> {
  const pending = pendingUpdates[pluginId]
  if (!pending) return { applied: false, reason: 'no_pending_update' }

  if (action === 'cancel') {
    return { applied: false, reason: 'cancelled' }
  }

  if (isPluginSubmitting(pluginId)) {
    return { applied: false, reason: 'submitting_in_progress' }
  }

  if (action === 'save_and_update') {
    if (pending.incompatible) {
      pending.recoverySnapshot = collectPluginRecoverySnapshot(pluginId)
      return { applied: false, reason: 'incompatible_api_blocked' }
    }
    const dirtyGuards = guardsForPlugin(pluginId).filter((g) => g.dirty)
    for (const guard of dirtyGuards) {
      if (!guard.onSave) {
        return { applied: false, reason: 'save_handler_missing' }
      }
      try {
        const saved = await guard.onSave()
        if (!saved) {
          return { applied: false, reason: 'save_failed' }
        }
        guard.dirty = false
        guard.lastSubmitUnknown = false
      } catch {
        return { applied: false, reason: 'save_failed' }
      }
    }
    flushUpdateWaiters(pluginId)
    return { applied: true }
  }

  // discard_and_update
  for (const guard of guardsForPlugin(pluginId)) {
    guard.dirty = false
    guard.lastSubmitUnknown = false
    try {
      guard.onDiscard?.()
    } catch {
      // 忽略清理回调异常
    }
  }
  flushUpdateWaiters(pluginId)
  return { applied: true }
}

export function clearPluginEditGuards(pluginId: string): void {
  for (const [id, entry] of activeGuards.entries()) {
    if (entry.pluginId === pluginId) {
      activeGuards.delete(id)
    }
  }
  delete pendingUpdates[pluginId]
  delete incompatibleBlockedPlugins[pluginId]
  updateWaiters.delete(pluginId)
}

export interface PluginLifecycleGuard {
  reportDirty: (dirty: boolean, options?: DirtyRegistrationOptions) => void
  beginSubmit: (submitId?: string) => string
  endSubmit: (submitId: string, outcome: SubmitOutcome) => void
  isSubmissionBlocked: ComputedRef<boolean>
  pendingUpdate: ComputedRef<PendingPluginUpdate | null>
  dispose: () => void
}

export function createPluginLifecycleGuard(pluginId: string | null): PluginLifecycleGuard {
  const normalizedId = String(pluginId || '').trim()
  const guardId = `guard_${nextGuardSeq++}`
  const entry: ActiveGuardEntry = {
    guardId,
    pluginId: normalizedId,
    dirty: false,
    label: normalizedId,
    submittingIds: new Set<string>(),
    lastSubmitUnknown: false,
  }
  if (normalizedId) {
    activeGuards.set(guardId, entry)
  }

  return {
    reportDirty(dirty: boolean, options?: DirtyRegistrationOptions) {
      entry.dirty = Boolean(dirty)
      if (options?.label !== undefined) entry.label = options.label
      if (options?.onSave !== undefined) entry.onSave = options.onSave
      if (options?.onDiscard !== undefined) entry.onDiscard = options.onDiscard
      if (options?.getRecoverySnapshot !== undefined) {
        entry.getRecoverySnapshot = options.getRecoverySnapshot
      }
      if (!entry.dirty && normalizedId && pendingUpdates[normalizedId]) {
        if (!isPluginDirty(normalizedId) && !isPluginSubmitting(normalizedId) && !hasUnknownSubmitOutcome(normalizedId)) {
          flushUpdateWaiters(normalizedId)
        }
      }
    },
    beginSubmit(submitId?: string): string {
      if (normalizedId && isPluginSubmissionBlocked(normalizedId)) {
        const snapshot = collectPluginRecoverySnapshot(normalizedId)
        if (pendingUpdates[normalizedId]) {
          pendingUpdates[normalizedId].recoverySnapshot = snapshot
        }
        throw new Error('PLUGIN_UPDATE_INCOMPATIBLE_BLOCKED')
      }
      const id = submitId || `submit_${nextSubmitSeq++}`
      entry.submittingIds.add(id)
      entry.lastSubmitUnknown = false
      if (normalizedId && pendingUpdates[normalizedId]) {
        pendingUpdates[normalizedId].awaitingSubmit = true
      }
      return id
    },
    endSubmit(submitId: string, outcome: SubmitOutcome) {
      entry.submittingIds.delete(submitId)
      if (outcome === 'succeeded') {
        entry.dirty = false
        entry.lastSubmitUnknown = false
      } else if (outcome === 'unknown') {
        entry.lastSubmitUnknown = true
      } else {
        entry.lastSubmitUnknown = false
      }
      if (!normalizedId || !pendingUpdates[normalizedId]) return
      const pending = pendingUpdates[normalizedId]
      pending.awaitingSubmit = isPluginSubmitting(normalizedId)
      pending.submitStatusUnknown = hasUnknownSubmitOutcome(normalizedId)
      pending.recoverySnapshot = collectPluginRecoverySnapshot(normalizedId)
      if (!pending.awaitingSubmit && !pending.submitStatusUnknown && !isPluginDirty(normalizedId)) {
        flushUpdateWaiters(normalizedId)
      }
    },
    isSubmissionBlocked: computed(() => (normalizedId ? Boolean(incompatibleBlockedPlugins[normalizedId]) : false)),
    pendingUpdate: computed(() => (normalizedId ? (pendingUpdates[normalizedId] ?? null) : null)),
    dispose() {
      activeGuards.delete(guardId)
    },
  }
}

export function usePluginEditGuard(pluginId: string | null): PluginLifecycleGuard {
  const guard = createPluginLifecycleGuard(pluginId)
  onUnmounted(() => guard.dispose())
  return guard
}
