import { describe, expect, it } from 'vitest'

import { formatBrowserDateTime } from '@/shared/time/datetime'
import { formatValue } from './metadata'

describe('dashboard metadata formatting', () => {
  it('renders datetime fields in the browser time zone', () => {
    const instant = '2026-07-14T00:00:00Z'

    expect(formatValue(instant, { key: 'created_at', valueType: 'datetime' }))
      .toBe(formatBrowserDateTime(instant))
  })
})
