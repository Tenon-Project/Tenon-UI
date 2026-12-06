import { describe, expect, it } from 'vitest'
import { validateRegexList } from '@/shared/editor/monarch/regexList'

describe('validateRegexList', () => {
  it('接受可编译的正则', () => {
    const text = ['^rm\\s+-rf', 'shutdown', '^reboot$'].join('\n')
    expect(validateRegexList(text)).toEqual([])
  })

  it('标记无法编译的正则行', () => {
    const text = ['^ok$', 'rm -rf [', '^fine$'].join('\n')
    const diagnostics = validateRegexList(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].startLineNumber).toBe(2)
    expect(diagnostics[0].severity).toBe('error')
    expect(diagnostics[0].message).toContain('正则无法编译')
  })

  it('忽略空行与注释行', () => {
    expect(validateRegexList('')).toEqual([])
    expect(validateRegexList('\n\n  \n')).toEqual([])
    expect(validateRegexList('# ^broken(\n')).toEqual([])
  })

  it('每一行的可编译性独立判定', () => {
    const diagnostics = validateRegexList('a(\n^b$')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].startLineNumber).toBe(1)
  })

  it('每条错误行都独立报告', () => {
    const diagnostics = validateRegexList('([\n*')
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics.map((item) => item.startLineNumber)).toEqual([1, 2])
  })
})
