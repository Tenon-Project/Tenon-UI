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
  const next: StyleState = { ...state }
  const nums = rawParams
    ? rawParams.split(';').map((part) => (part === '' ? 0 : Number.parseInt(part, 10)))
    : [0]

  for (let i = 0; i < nums.length; i += 1) {
    const code = nums[i]
    if (Number.isNaN(code)) continue
    if (code === 0) {
      return {}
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
  let state: StyleState = {}
  const chars: string[] = []
  const charStyles: StyleState[] = []
  let i = 0
  const len = input.length

  while (i < len) {
    const ch = input[i]
    if (ch === '\x1b') {
      const next = input[i + 1]
      if (next === '[') {
        let j = i + 2
        while (j < len && j - i <= MAX_INCOMPLETE_SEQ_BYTES) {
          const c = input.charCodeAt(j)
          if (c >= 0x40 && c <= 0x7e) {
            if (input[j] === 'm') {
              state = applySgr(state, input.slice(i + 2, j))
            }
            i = j + 1
            break
          }
          j += 1
        }
        if (j >= len || j - i > MAX_INCOMPLETE_SEQ_BYTES) {
          // 未闭合或超限控制序列安全丢弃
          i = j
        }
        continue
      }
      if (next === ']') {
        let j = i + 2
        while (j < len && j - i <= MAX_INCOMPLETE_SEQ_BYTES) {
          if (input[j] === '\x07') {
            j += 1
            break
          }
          if (input[j] === '\x1b' && input[j + 1] === '\\') {
            j += 2
            break
          }
          j += 1
        }
        i = j
        continue
      }
      i += 2
      continue
    }
    if (ch === '\b') {
      if (chars.length > 0) {
        chars.pop()
        charStyles.pop()
      }
      i += 1
      continue
    }
    chars.push(ch)
    charStyles.push(state)
    i += 1
  }

  const text = chars.join('')
  const spans: TextStyleSpan[] = []
  let pos = 0
  while (pos < charStyles.length) {
    const st = charStyles[pos]
    let end = pos + 1
    while (end < charStyles.length && sameStyle(st, charStyles[end])) {
      end += 1
    }
    if (hasAnyStyle(st)) {
      spans.push({ start: pos, end, ...st })
      if (spans.length > MAX_SPANS_PER_SEGMENT) {
        return { text, styles: [] }
      }
    }
    pos = end
  }
  return { text, styles: spans }
}
