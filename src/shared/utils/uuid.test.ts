import { describe, expect, it } from 'vitest'

import { isSameUuid } from '@/shared/utils/uuid'

const DASHED = 'fc2bd0c4-b444-422e-9753-42a5bd2fc28b'
const COMPACT = 'fc2bd0c4b444422e975342a5bd2fc28b'

describe('isSameUuid', () => {
  it('matches the dashed and compact spellings of the same uuid', () => {
    expect(isSameUuid(DASHED, COMPACT)).toBe(true)
    expect(isSameUuid(COMPACT, DASHED)).toBe(true)
  })

  it('ignores letter case', () => {
    expect(isSameUuid(DASHED.toUpperCase(), COMPACT)).toBe(true)
  })

  it('rejects different uuids', () => {
    expect(isSameUuid(DASHED, 'fc2bd0c4-b444-422e-9753-42a5bd2fc28c')).toBe(false)
    expect(isSameUuid(DASHED, COMPACT.slice(0, -1))).toBe(false)
  })

  it('treats empty and non-string values as never matching', () => {
    expect(isSameUuid('', '')).toBe(false)
    expect(isSameUuid(undefined, undefined)).toBe(false)
    expect(isSameUuid(null, null)).toBe(false)
    expect(isSameUuid(DASHED, undefined)).toBe(false)
    expect(isSameUuid(123, 123)).toBe(false)
  })
})
