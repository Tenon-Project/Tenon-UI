import { describe, it, expect, vi } from 'vitest'

vi.mock('@/i18n', () => ({
  i18n: {
    global: {
      t: (key: string, params?: Record<string, any>) => {
        if (key === 'common.duration.hoursMinutesSeconds') {
          return `${params?.hours}h ${params?.minutes}m ${params?.seconds}s`
        }
        return key
      },
    },
  },
}))

import format from './format'

describe('formatBytes', () => {
  it('returns "0 Bytes" for 0', () => {
    expect(format.formatBytes(0)).toBe('0 Bytes')
  })

  it('formats bytes correctly', () => {
    expect(format.formatBytes(1024)).toBe('1 KB')
    expect(format.formatBytes(1048576)).toBe('1 MB')
    expect(format.formatBytes(1073741824)).toBe('1 GB')
  })

  it('formats fractional sizes', () => {
    expect(format.formatBytes(1536)).toBe('1.5 KB')
    expect(format.formatBytes(2621440)).toBe('2.5 MB')
  })

  it('keeps sub-byte chart ticks in bytes instead of leaking an undefined unit', () => {
    expect(format.formatBytes(0.5)).toBe('0.5 Bytes')
    expect(format.formatBytes(Number.NaN)).toBe('0 Bytes')
  })
})

describe('formatPercentage', () => {
  it('formats number to one decimal place', () => {
    expect(format.formatPercentage(33.333)).toBe('33.3')
    expect(format.formatPercentage(50)).toBe('50')
  })

  it('caps at 100', () => {
    expect(format.formatPercentage(150)).toBe('100')
  })

  it('handles string input', () => {
    expect(format.formatPercentage('75.5')).toBe('75.5')
  })
})

describe('formatTimestampToStr', () => {
  it('formats a Date to YYYY-MM-DD HH:mm:ss', () => {
    const date = new Date(2024, 0, 5, 14, 3, 7) // Jan 5, 2024 14:03:07
    expect(format.formatTimestampToStr(date)).toBe('2024-01-05 14:03:07')
  })

  it('pads single-digit values with zeros', () => {
    const date = new Date(2024, 2, 1, 9, 5, 3)
    expect(format.formatTimestampToStr(date)).toBe('2024-03-01 09:05:03')
  })
})

describe('convertToTimestamp', () => {
  it('converts valid date string to timestamp', () => {
    const result = format.convertToTimestamp('2024-01-01T00:00:00')
    expect(result).toBeTypeOf('number')
    expect(result).toBeGreaterThan(0)
  })

  it('returns null for invalid date string', () => {
    expect(format.convertToTimestamp('not-a-date')).toBeNull()
  })
})

describe('maximumNumber', () => {
  it('returns the number when under max', () => {
    expect(format.maximumNumber(50)).toBe(50)
  })

  it('returns "max-1+" when over max', () => {
    expect(format.maximumNumber(150)).toBe('99+')
  })

  it('supports custom max', () => {
    expect(format.maximumNumber(500, 200)).toBe('199+')
  })
})
