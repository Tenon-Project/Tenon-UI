/** ANSI SGR 样式与控制字符安全解析器（纯文本节点输出，严禁拼接 HTML）。 */
import type { TextStyleSpan } from './types'

const MAX_INCOMPLETE_SEQ_BYTES = 4096
const MAX_SPANS_PER_SEGMENT = 256

const BASE_COLORS: readonly string[] = [
  '#1e1e1e', '#cd3131', '#0dbc79', '#e5e510',
  '#2472c8', '#bc3fbc', '#11a8cd', '#e5e5e5',
]
const BRIGHT_COLORS: readonly string[] = [
  '#666666', '#f14c4c', '#23d18b', '#f5f543',
  '#3b8eea', '#d670d6', '#29b8db', '#ffffff',
]

function color256(n: number): string | undefined {
  if (n < 0 || n > 255) return undefined
  if (n < 8) return BASE_COLORS[n]
  if (n < 16) return BRIGHT_COLORS[n - 8]
  if (n < 232) {
    const v = n - 16
    const r = Math.floor(v / 36)
    const g = Math.floor((v % 36) / 6)
    const b = v % 6
    const conv = (c: number) => (c === 0 ? 0 : 55 + c * 40)
    return `#${conv(r).toString(16).padStart(2, '0')}${conv(g).toString(16).padStart(2, '0')}${conv(b).toString(16).padStart(2, '0')}`
  }
  const gray = 8 + (n - 232) * 10
  const hex = gray.toString(16).padStart(2, '0')
  return `#${hex}${hex}${hex}`
}

interface StyleState {
  fg?: string
  bg?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
}

function sameStyle(a: StyleState, b: StyleState): boolean {
  return a.fg === b.fg
    && a.bg === b.bg
    && !!a.bold === !!b.bold
    && !!a.italic === !!b.italic
    && !!a.underline === !!b.underline
    && !!a.strike === !!b.strike
}

function hasAnyStyle(s: StyleState): boolean {
  return !!(s.fg || s.bg || s.bold || s.italic || s.underline || s.strike)
}

function applySgr(state: StyleState, rawParams: string): StyleState {
  let next: StyleState = { ...state }
  const nums = rawParams
    ? rawParams.split(';').map((part) => (part === '' ? 0 : Number.parseInt(part, 10)))
    : [0]

  for (let i = 0; i < nums.length; i += 1) {
    const code = nums[i]
    if (Number.isNaN(code)) continue
    if (code === 0) {
      next = {}
    } else if (code === 1) {
      next.bold = true
    } else if (code === 3) {
      next.italic = true
    } else if (code === 4) {
      next.underline = true
    } else if (code === 9) {
      next.strike = true
    } else if (code === 22) {
      next.bold = false
    } else if (code === 23) {
      next.italic = false
    } else if (code === 24) {
      next.underline = false
    } else if (code === 29) {
      next.strike = false
    } else if (code >= 30 && code <= 37) {
      next.fg = BASE_COLORS[code - 30]
    } else if (code === 39) {
      delete next.fg
    } else if (code >= 40 && code <= 47) {
      next.bg = BASE_COLORS[code - 40]
    } else if (code === 49) {
      delete next.bg
    } else if (code >= 90 && code <= 97) {
      next.fg = BRIGHT_COLORS[code - 90]
    } else if (code >= 100 && code <= 107) {
      next.bg = BRIGHT_COLORS[code - 100]
    } else if (code === 38 || code === 48) {
      const mode = nums[i + 1]
      const target = code === 38 ? 'fg' : 'bg'
      if (mode === 5 && i + 2 < nums.length) {
        const hex = color256(nums[i + 2])
        if (hex) next[target] = hex
        i += 2
      } else if (mode === 2 && i + 4 < nums.length) {
        const r = Math.min(255, Math.max(0, nums[i + 2] || 0))
        const g = Math.min(255, Math.max(0, nums[i + 3] || 0))
        const b = Math.min(255, Math.max(0, nums[i + 4] || 0))
        next[target] = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
        i += 4
      }
    }
  }
  return next
}

export interface ParsedAnsiLine {
  text: string
  styles: TextStyleSpan[]
}

/**
 * 解析单行 ANSI SGR 样式与退格字符，过滤其余控制序列（OSC/光标移动/闪烁等）。
 */
export function parseAnsiLine(input: string): ParsedAnsiLine {
  if (!/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(input)) return { text: input, styles: [] }
  let state: StyleState = {}
  const chars: string[] = []
  const charStyles: StyleState[] = []
  let cursor = 0
  let pendingCr = false
  let i = 0
  const len = input.length
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
  const control = /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g
  function write(text: string) {
    if (pendingCr) { chars.length = 0; charStyles.length = 0; cursor = 0; pendingCr = false }
    const parts = segmenter ? Array.from(segmenter.segment(text), item => item.segment) : Array.from(text)
    for (const part of parts) { chars[cursor] = part; charStyles[cursor] = state; cursor++ }
  }
  function controlEnd(from: number, bell: boolean): number {
    for (let j = from; j < len; j++) {
      if (input[j] === '\x9c' || (input[j] === '\x1b' && input[j + 1] === '\\')) return j + (input[j] === '\x1b' ? 2 : 1)
      if (bell && input[j] === '\x07') return j + 1
    }
    return len
  }
  while (i < len) {
    control.lastIndex = i
    const nextControl = control.exec(input)?.index ?? len
    if (nextControl > i) { write(input.slice(i, nextControl)); i = nextControl; continue }
    const ch = input[i]
    const following = input[i + 1]
    if (ch === '\x1b' || ch === '\x9b') {
      if (ch === '\x9b' || following === '[') {
        const from = i + (ch === '\x9b' ? 1 : 2)
        let j = from
        while (j < len) {
          const c = input.charCodeAt(j)
          if (c >= 0x40 && c <= 0x7e) break
          j++
        }
        if (j < len && j - from <= MAX_INCOMPLETE_SEQ_BYTES && input[j] === 'm' && /^[0-9;]*$/.test(input.slice(from, j))) state = applySgr(state, input.slice(from, j))
        i = j < len ? j + 1 : len
        continue
      }
      if ([']','P','X','^','_'].includes(following || '')) { i = controlEnd(i + 2, following === ']'); continue }
      let j = i + 1
      while (j < len && input.charCodeAt(j) >= 0x20 && input.charCodeAt(j) <= 0x2f) j++
      i = j < len ? j + 1 : len
      continue
    }
    if (['\x90','\x98','\x9d','\x9e','\x9f'].includes(ch)) { i = controlEnd(i + 1, ch === '\x9d'); continue }
    if (ch === '\b') { if (!pendingCr) cursor = Math.max(0, cursor - 1) }
    else if (ch === '\r') { cursor = 0; pendingCr = true }
    else if (ch === '\t') write(ch)
    i++
  }
  const text = chars.join('')
  const spans: TextStyleSpan[] = []
  let pos = 0
  let utf16 = 0
  while (pos < charStyles.length) {
    const st = charStyles[pos]
    let end = pos + 1
    while (end < charStyles.length && sameStyle(st, charStyles[end])) end++
    const begin = utf16
    for (let k = pos; k < end; k++) utf16 += chars[k].length
    if (hasAnyStyle(st)) {
      spans.push({ start: begin, end: utf16, ...st })
      if (spans.length > MAX_SPANS_PER_SEGMENT) return { text, styles: [] }
    }
    pos = end
  }
  return { text, styles: spans }
}
