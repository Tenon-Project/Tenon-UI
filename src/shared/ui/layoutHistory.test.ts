import { describe, expect, it } from 'vitest'
import {
  clearLayoutHistory,
  createLayoutHistory,
  isEditableKeyboardTarget,
  pushHistorySnapshot,
  redoHistory,
  undoHistory,
} from './layoutHistory'

describe('layoutHistory', () => {
  it('supports push, undo, redo and clears future on new push', () => {
    let history = createLayoutHistory<{ x: number }>(10)
    history = pushHistorySnapshot(history, { x: 0 })
    history = pushHistorySnapshot(history, { x: 1 })

    const step1 = undoHistory(history, { x: 2 })
    expect(step1.value).toEqual({ x: 1 })
    expect(step1.history.past).toHaveLength(1)
    expect(step1.history.future).toEqual([{ x: 2 }])

    const step2 = redoHistory(step1.history, { x: 1 })
    expect(step2.value).toEqual({ x: 2 })
    expect(step2.history.future).toHaveLength(0)

    const clearedFuture = pushHistorySnapshot(step1.history, { x: 9 })
    expect(clearedFuture.future).toHaveLength(0)
  })

  it('enforces maxSize and clears history', () => {
    let history = createLayoutHistory<number>(2)
    history = pushHistorySnapshot(history, 1)
    history = pushHistorySnapshot(history, 2)
    history = pushHistorySnapshot(history, 3)

    expect(history.past).toEqual([2, 3])
    expect(clearLayoutHistory(history).past).toEqual([])
  })

  it('identifies editable keyboard targets accurately', () => {
    const input = document.createElement('input')
    const textarea = document.createElement('textarea')
    const button = document.createElement('button')
    expect(isEditableKeyboardTarget(input)).toBe(true)
    expect(isEditableKeyboardTarget(textarea)).toBe(true)
    expect(isEditableKeyboardTarget(button)).toBe(false)
    expect(isEditableKeyboardTarget(null)).toBe(false)
  })
})
