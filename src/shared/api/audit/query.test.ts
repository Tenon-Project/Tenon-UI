import { describe, expect, it } from 'vitest'
import { normalizeAuditQueryParams } from './query'

describe('audit query params', () => {
  it('serializes shared audit filters into backend-supported query keys', () => {
    expect(normalizeAuditQueryParams({
      page: 1,
      pageSize: 20,
      date_range: {
        start: '2026-06-01T00:00',
        end: '2026-06-02T00:00',
      },
      level: [2, 3],
      user: 'admin',
      action: 0,
      module: '',
    })).toEqual({
      page: 1,
      pageSize: 20,
      'date_range[start]': '2026-06-01T00:00',
      'date_range[end]': '2026-06-02T00:00',
      level: '2,3',
      user: 'admin',
      action: 0,
    })
  })

  it('keeps the web-status date alias while flattening date ranges', () => {
    expect(normalizeAuditQueryParams({
      date: {
        start: '2026-06-01T00:00',
        end: '2026-06-02T00:00',
      },
      open: 'true',
    })).toEqual({
      'date[start]': '2026-06-01T00:00',
      'date[end]': '2026-06-02T00:00',
      open: 'true',
    })
  })
})
