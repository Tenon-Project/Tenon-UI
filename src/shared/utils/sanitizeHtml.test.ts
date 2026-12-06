import { describe, expect, it } from 'vitest'

import { sanitizeHtml, sanitizeSvg } from './sanitizeHtml'

describe('sanitizeHtml', () => {
  it('removes scripts, event handlers, and javascript URLs from message HTML', () => {
    const result = sanitizeHtml(`
      <p onclick="alert(1)">hello</p>
      <script>alert(1)</script>
      <a href="javascript:alert(1)">bad</a>
      <a href="https://example.com">good</a>
    `)

    expect(result).not.toContain('onclick')
    expect(result).not.toContain('<script')
    expect(result).not.toContain('javascript:')
    expect(result).toContain('https://example.com')
  })

  it('rejects protocol-relative links and hardens newly opened message links', () => {
    const result = sanitizeHtml(`
      <a href="//evil.example/path">protocol relative</a>
      <a href="\\\\evil.example/path">backslash relative</a>
      <a href="https://safe.example" target="_blank" rel="author">safe</a>
    `)

    expect(result).not.toContain('//evil.example')
    expect(result).not.toContain('\\\\evil.example')
    expect(result).toContain('href="https://safe.example"')
    expect(result).toContain('target="_blank"')
    expect(result).toContain('rel="noopener noreferrer"')
  })

  it('keeps safe SVG shapes but strips scriptable attributes', () => {
    const result = sanitizeSvg(`
      <svg viewBox="0 0 24 24" onload="alert(1)">
        <path d="M0 0h24v24H0z" fill="currentColor" />
        <script>alert(1)</script>
        <use xlink:href="javascript:alert(1)" />
      </svg>
    `)

    expect(result).toContain('<svg')
    expect(result).toContain('<path')
    expect(result).not.toContain('onload')
    expect(result).not.toContain('<script')
    expect(result).not.toContain('javascript:')
  })

  it('sanitizes nested payloads inside disallowed wrapper tags and drops scriptable subtrees', () => {
    const htmlResult = sanitizeHtml(
      '<foo><img src="x" onerror="alert(1)"><a href="javascript:alert(2)" onclick="alert(3)">click</a><script>alert(4)</script></foo>',
    )
    expect(htmlResult).not.toContain('<img')
    expect(htmlResult).not.toContain('onerror')
    expect(htmlResult).not.toContain('onclick')
    expect(htmlResult).not.toContain('javascript:')
    expect(htmlResult).not.toContain('alert(4)')
    expect(htmlResult).toContain('click')

    const svgResult = sanitizeSvg(
      '<svg viewBox="0 0 24 24"><desc><img src="x" onerror="alert(1)" /></desc><foreignObject><script>alert(2)</script></foreignObject></svg>',
    )
    expect(svgResult).not.toContain('<img')
    expect(svgResult).not.toContain('onerror')
    expect(svgResult).not.toContain('foreignObject')
    expect(svgResult).not.toContain('alert(2)')
  })
})
