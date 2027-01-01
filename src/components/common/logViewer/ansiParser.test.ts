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

  it('overwrites a grapheme, preserves untouched suffix and retains a trailing backspace', () => {
    expect(parseAnsiLine('A😀中\b\bB').text).toBe('AB中')
    expect(parseAnsiLine('a👩‍💻\b').text).toBe('a👩‍💻')
    expect(parseAnsiLine('a👩‍💻\b新').text).toBe('a新')
  })
  it('resets combined SGR, normalizes CR and removes non-rendering control strings', () => {
    const result = parseAnsiLine('stale\r\x1b[0;31m新\x1b[0m\x1bPprivate\x1b\\\x1b]52;private\x07OK')
    expect(result.text).toBe('新OK')
    expect(result.styles).toEqual([{ start: 0, end: 1, fg: '#cd3131' }])
  })
  it('compares 64-bit decimal offsets using BigInt', () => {
    expect(compareOffsets('9', '10')).toBe(-1)
    expect(compareOffsets('9223372036854775807', '9223372036854775806')).toBe(1)
  })
})
