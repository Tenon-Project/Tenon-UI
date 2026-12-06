import { describe, it, expect } from 'vitest'
import objectUtils from './objectUtils'

describe('object_select_value_to_list', () => {
  it('extracts values by key from array of objects', () => {
    const data = [
      { id: 1, name: 'a' },
      { id: 2, name: 'b' },
      { id: 3, name: 'c' },
    ]
    expect(objectUtils.object_select_value_to_list(data, 'id')).toEqual([1, 2, 3])
    expect(objectUtils.object_select_value_to_list(data, 'name')).toEqual(['a', 'b', 'c'])
  })

  it('returns empty array for empty input', () => {
    expect(objectUtils.object_select_value_to_list([], 'key')).toEqual([])
  })

  it('returns undefined for missing keys', () => {
    const data = [{ a: 1 }, { b: 2 }]
    expect(objectUtils.object_select_value_to_list(data, 'c')).toEqual([undefined, undefined])
  })
})

describe('isPlainObject', () => {
  it('returns true for plain objects', () => {
    expect(objectUtils.isPlainObject({})).toBe(true)
    expect(objectUtils.isPlainObject({ a: 1 })).toBe(true)
    expect(objectUtils.isPlainObject(Object.create(null))).toBe(true)
  })

  it('returns false for non-plain objects', () => {
    expect(objectUtils.isPlainObject(null)).toBe(false)
    expect(objectUtils.isPlainObject(undefined)).toBe(false)
    expect(objectUtils.isPlainObject(42)).toBe(false)
    expect(objectUtils.isPlainObject('string')).toBe(false)
    expect(objectUtils.isPlainObject([1, 2])).toBe(false)
    expect(objectUtils.isPlainObject(new Date())).toBe(false)
  })
})
