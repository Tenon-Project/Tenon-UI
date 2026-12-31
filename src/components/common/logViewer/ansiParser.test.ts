import { describe, expect, it } from 'vitest'
import { parseAnsiLine } from './ansiParser'
import { compareOffsets } from './types'

describe('ansiParser', () => {
  it('parses basic SGR colors and bold while stripping control codes', () => {
    const res = parseAnsiLine('\x1b[1;31mERR\x1b[0m \x1b]0;title\x07ok')
    expect(res.text).toBe('ERR ok')
    expect(res.styles).toHaveLength(1)
    expect(res.styles[0]).toMatchObject({ start: 0, end: 3, bold: true, fg: '#cd3131' })
  })

  it('handles backspace without crossing line start', () => {
    const res = parseAnsiLine('\b\bab\bc')
    expect(res.text).toBe('ac')
  })

  it('compares 64-bit decimal offsets using BigInt', () => {
    expect(compareOffsets('9', '10')).toBe(-1)
    expect(compareOffsets('9223372036854775807', '9223372036854775806')).toBe(1)
  })
})
