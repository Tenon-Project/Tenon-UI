import { describe, expect, it } from 'vitest'

import { BYTE_UNITS, formatScaledByteValue, resolveByteScale, scaleByteValues } from '../units'

describe('resolveByteScale', () => {
  it('keeps bytes below 1 KB in B', () => {
    expect(resolveByteScale(0)).toEqual({ divisor: 1, unit: 'B' })
    expect(resolveByteScale(1023)).toEqual({ divisor: 1, unit: 'B' })
  })

  it('switches to KB, MB and GB at the 1024 boundaries', () => {
    expect(resolveByteScale(1024)).toEqual({ divisor: 1024, unit: 'KB' })
    expect(resolveByteScale(1024 ** 2)).toEqual({ divisor: 1024 ** 2, unit: 'MB' })
    expect(resolveByteScale(1024 ** 3)).toEqual({ divisor: 1024 ** 3, unit: 'GB' })
    expect(resolveByteScale(1024 ** 4)).toEqual({ divisor: 1024 ** 4, unit: 'TB' })
  })

  it('uses the largest available unit for huge values and tolerates invalid input', () => {
    expect(resolveByteScale(1024 ** 9)).toEqual({
      divisor: 1024 ** (BYTE_UNITS.length - 1),
      unit: 'PB',
    })
    expect(resolveByteScale(Number.NaN)).toEqual({ divisor: 1, unit: 'B' })
    expect(resolveByteScale(-2048)).toEqual({ divisor: 1024, unit: 'KB' })
  })
})

describe('scaleByteValues', () => {
  it('scales finite values and preserves gaps', () => {
    const values = [1024 * 1024 * 1024, null, 512 * 1024 * 1024]

    expect(scaleByteValues(values, resolveByteScale(1024 ** 3))).toEqual([1, null, 0.5])
  })
})

describe('formatScaledByteValue', () => {
  it('rounds to the requested precision without trailing zeros', () => {
    expect(formatScaledByteValue(114.041)).toBe('114.04')
    expect(formatScaledByteValue(1.5)).toBe('1.5')
    expect(formatScaledByteValue(2)).toBe('2')
  })

  it('renders a placeholder for non-finite values', () => {
    expect(formatScaledByteValue(Number.NaN)).toBe('-')
    expect(formatScaledByteValue(Number.POSITIVE_INFINITY)).toBe('-')
  })
})
