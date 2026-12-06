/**
 * 轻量级布局撤销/重做历史栈，供仪表盘编辑器与大屏编辑器共用。
 */

export interface LayoutHistory<T> {
  past: T[]
  future: T[]
  maxSize: number
}

function cloneSnapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function createLayoutHistory<T>(maxSize = 30): LayoutHistory<T> {
  return {
    past: [],
    future: [],
    maxSize: Math.max(1, maxSize),
  }
}

export function pushHistorySnapshot<T>(history: LayoutHistory<T>, snapshot: T): LayoutHistory<T> {
  const nextPast = [...history.past, cloneSnapshot(snapshot)]
  if (nextPast.length > history.maxSize) {
    nextPast.splice(0, nextPast.length - history.maxSize)
  }
  return {
    ...history,
    past: nextPast,
    future: [],
  }
}

export function undoHistory<T>(
  history: LayoutHistory<T>,
  current: T,
): { history: LayoutHistory<T>; value: T | null } {
  if (history.past.length === 0) {
    return { history, value: null }
  }
  const previous = history.past[history.past.length - 1]
  const nextPast = history.past.slice(0, -1)
  const nextFuture = [cloneSnapshot(current), ...history.future].slice(0, history.maxSize)
  return {
    history: {
      ...history,
      past: nextPast,
      future: nextFuture,
    },
    value: cloneSnapshot(previous),
  }
}

export function redoHistory<T>(
  history: LayoutHistory<T>,
  current: T,
): { history: LayoutHistory<T>; value: T | null } {
  if (history.future.length === 0) {
    return { history, value: null }
  }
  const [next, ...restFuture] = history.future
  const nextPast = [...history.past, cloneSnapshot(current)]
  if (nextPast.length > history.maxSize) {
    nextPast.splice(0, nextPast.length - history.maxSize)
  }
  return {
    history: {
      ...history,
      past: nextPast,
      future: restFuture,
    },
    value: cloneSnapshot(next),
  }
}

export function clearLayoutHistory<T>(history: LayoutHistory<T>): LayoutHistory<T> {
  return {
    ...history,
    past: [],
    future: [],
  }
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true
  if (target.isContentEditable) return true
  return false
}
