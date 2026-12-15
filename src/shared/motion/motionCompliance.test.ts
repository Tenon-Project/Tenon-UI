import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC_ROOT = path.resolve(__dirname, '../..')
const PLUGINS_ROOT = path.resolve(SRC_ROOT, '../../src/plugins')

/**
 * 匹配完整（含多行）的 CSS transition / transition-property 声明，
 * 拦截 `all` 以及所有非 transform/opacity 布局或重绘属性。
 */
const TRANSITION_DECL_RE = /transition(?:-property)?\s*:([^;{}]+);/gi
const ALLOWED_TRANSITION_PROPS = new Set(['transform', 'opacity', 'none'])

function splitTopLevelCommas(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      parts.push(value.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(value.slice(start).trim())
  return parts.filter(Boolean)
}

function findNonAllowedTransitionProperty(value: string): string | null {
  const cleaned = value.replace(/!important/gi, '').trim()
  if (!cleaned || cleaned.toLowerCase() === 'none') return null
  for (const segment of splitTopLevelCommas(cleaned)) {
    const firstToken = segment.split(/\s+/)[0]?.toLowerCase() || ''
    if (!ALLOWED_TRANSITION_PROPS.has(firstToken)) {
      return firstToken || segment
    }
  }
  return null
}

const NON_GPU_KEYFRAME_PROP_RE =
  /\b(box-shadow|width|height|max-height|max-width|top|left|right|bottom|margin|padding|background-position|background-color|border-color|outline-color|filter)\s*:/i

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function extractStyles(filePath: string, raw: string): string {
  if (!filePath.endsWith('.vue')) return raw
  const blocks: string[] = []
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi
  let match: RegExpExecArray | null
  while ((match = styleRe.exec(raw)) !== null) {
    blocks.push(match[1])
  }
  return blocks.join('\n')
}

function extractKeyframesBlocks(css: string): Array<{ name: string; body: string }> {
  const results: Array<{ name: string; body: string }> = []
  const headerRe = /@keyframes\s+([\w-]+)\s*\{/g
  let match: RegExpExecArray | null
  while ((match = headerRe.exec(css)) !== null) {
    const name = match[1]
    let depth = 1
    let idx = headerRe.lastIndex
    while (idx < css.length && depth > 0) {
      if (css[idx] === '{') depth++
      else if (css[idx] === '}') depth--
      idx++
    }
    results.push({ name, body: css.slice(headerRe.lastIndex, idx - 1) })
  }
  return results
}

function walkStyleSources(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', '.git', 'venv', '.venv', '__pycache__', 'test_plugin'].includes(entry.name)) continue
      walkStyleSources(full, acc)
    } else if (
      /\.(vue|scss|css)$/.test(entry.name) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.spec.ts')
    ) {
      acc.push(full)
    }
  }
  return acc
}

describe('Tenon motion compliance guard', () => {
  const files = [
    ...walkStyleSources(SRC_ROOT),
    ...(fs.existsSync(PLUGINS_ROOT) ? walkStyleSources(PLUGINS_ROOT) : []),
  ]

  it('strictly allows only transform/opacity (or none) in transition declarations across host and builtin plugins', () => {
    const violations: string[] = []
    for (const file of files) {
      const raw = fs.readFileSync(file, 'utf-8')
      const css = stripComments(extractStyles(file, raw))
      TRANSITION_DECL_RE.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = TRANSITION_DECL_RE.exec(css)) !== null) {
        const value = match[1].trim()
        const bad = findNonAllowedTransitionProperty(value)
        if (bad) {
          violations.push(`${path.relative(SRC_ROOT, file)} :: transition property "${bad}" is not in [transform, opacity] -> ${value.replace(/\s+/g, ' ').slice(0, 90)}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('forbids non-transform/opacity properties inside @keyframes across all Vue/CSS/SCSS files', () => {
    const violations: string[] = []
    for (const file of files) {
      const raw = fs.readFileSync(file, 'utf-8')
      const css = stripComments(extractStyles(file, raw))
      for (const { name, body } of extractKeyframesBlocks(css)) {
        const bad = NON_GPU_KEYFRAME_PROP_RE.exec(body)
        if (bad) {
          violations.push(`${path.relative(SRC_ROOT, file)} :: @keyframes ${name} uses ${bad[1]}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('defines global prefers-reduced-motion and manual html[data-motion="reduced"] rules in motion.scss', () => {
    const motionCss = fs.readFileSync(path.join(SRC_ROOT, 'styles/motion.scss'), 'utf-8')
    expect(motionCss).toContain('@media (prefers-reduced-motion: reduce)')
    expect(motionCss).toContain("html[data-motion='reduced']")
    expect(motionCss).toContain('--tenon-motion-ease-enter')
    expect(motionCss).toContain('--tenon-motion-duration-enter')
  })
})
