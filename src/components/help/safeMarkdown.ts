import { HELP_ASSETS_PATH_PREFIX } from '@/shared/api/paths'

export type MarkdownInline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong'; children: MarkdownInline[] }
  | { type: 'link'; text: string; href: string; external: boolean }

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; id: string; inline: MarkdownInline[] }
  | { type: 'paragraph'; inline: MarkdownInline[] }
  | { type: 'quote'; inline: MarkdownInline[] }
  | { type: 'code'; language: string; text: string }
  | { type: 'list'; ordered: boolean; items: MarkdownInline[][] }
  | { type: 'image'; alt: string; src: string }
  | { type: 'table'; headers: MarkdownInline[][]; rows: MarkdownInline[][][] }
  | { type: 'divider'; }

const INLINE_PATTERN = /(`[^`\n]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*\n]+?\*\*|__[^_\n]+?__)/g
const IMAGE_PATTERN = /^!\[([^\]]*)\]\(([^)]+)\)$/
const HEADING_PATTERN = /^(#{1,4})\s+(.+)$/
const UNORDERED_PATTERN = /^\s*[-*+]\s+(.+)$/
const ORDERED_PATTERN = /^\s*\d+[.)]\s+(.+)$/
const TABLE_DIVIDER_PATTERN = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/

function safeHref(value: string): { href: string; external: boolean } | null {
  const href = value.trim().split(/\s+/, 1)[0].replace(/^<|>$/g, '')
  if (href.startsWith('/')) return { href, external: false }
  if (href.startsWith('#')) return { href, external: false }
  try {
    const url = new URL(href)
    if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return null
    return { href: url.toString(), external: true }
  } catch {
    return null
  }
}

export function parseMarkdownInline(value: string): MarkdownInline[] {
  const tokens: MarkdownInline[] = []
  let cursor = 0
  for (const match of value.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0
    if (index > cursor) tokens.push({ type: 'text', text: value.slice(cursor, index) })
    const token = match[0]
    if (token.startsWith('`')) {
      tokens.push({ type: 'code', text: token.slice(1, -1) })
    } else if (token.startsWith('**') || token.startsWith('__')) {
      tokens.push({ type: 'strong', children: parseMarkdownInline(token.slice(2, -2)) })
    } else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
      const normalized = link ? safeHref(link[2]) : null
      tokens.push(normalized
        ? { type: 'link', text: link?.[1] || '', ...normalized }
        : { type: 'text', text: link?.[1] || token })
    }
    cursor = index + token.length
  }
  if (cursor < value.length) tokens.push({ type: 'text', text: value.slice(cursor) })
  return tokens.length ? tokens : [{ type: 'text', text: value }]
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u3400-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

function tableCells(line: string): string[] {
  return line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim())
}

export function parseSafeMarkdown(content: string): MarkdownBlock[] {
  const lines = String(content || '').replace(/\r\n?/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) {
      index += 1
      continue
    }
    if (line.startsWith('```')) {
      const language = line.slice(3).trim().slice(0, 32)
      const code: string[] = []
      index += 1
      while (index < lines.length && !lines[index].startsWith('```')) {
        code.push(lines[index])
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push({ type: 'code', language, text: code.join('\n') })
      continue
    }
    const heading = HEADING_PATTERN.exec(line)
    if (heading) {
      const level = Math.min(4, heading[1].length) as 1 | 2 | 3 | 4
      blocks.push({ type: 'heading', level, id: slugify(heading[2]), inline: parseMarkdownInline(heading[2]) })
      index += 1
      continue
    }
    const image = IMAGE_PATTERN.exec(line.trim())
    if (image) {
      const source = safeHref(image[2])
      if (source && (source.href.startsWith(HELP_ASSETS_PATH_PREFIX) || source.href.startsWith('https://'))) {
        blocks.push({ type: 'image', alt: image[1], src: source.href })
      }
      index += 1
      continue
    }
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      blocks.push({ type: 'divider' })
      index += 1
      continue
    }
    if (index + 1 < lines.length && line.includes('|') && TABLE_DIVIDER_PATTERN.test(lines[index + 1])) {
      const headers = tableCells(line).map(parseMarkdownInline)
      const rows: MarkdownInline[][][] = []
      index += 2
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        rows.push(tableCells(lines[index]).map(parseMarkdownInline))
        index += 1
      }
      blocks.push({ type: 'table', headers, rows })
      continue
    }
    const unordered = UNORDERED_PATTERN.exec(line)
    const ordered = ORDERED_PATTERN.exec(line)
    if (unordered || ordered) {
      const orderedList = Boolean(ordered)
      const items: MarkdownInline[][] = []
      while (index < lines.length) {
        const item = (orderedList ? ORDERED_PATTERN : UNORDERED_PATTERN).exec(lines[index])
        if (!item) break
        items.push(parseMarkdownInline(item[1]))
        index += 1
      }
      blocks.push({ type: 'list', ordered: orderedList, items })
      continue
    }
    if (line.trimStart().startsWith('>')) {
      blocks.push({ type: 'quote', inline: parseMarkdownInline(line.trimStart().slice(1).trim()) })
      index += 1
      continue
    }
    const paragraph: string[] = [line.trim()]
    index += 1
    while (index < lines.length && lines[index].trim()) {
      if (
        lines[index].startsWith('```')
        || HEADING_PATTERN.test(lines[index])
        || IMAGE_PATTERN.test(lines[index].trim())
        || UNORDERED_PATTERN.test(lines[index])
        || ORDERED_PATTERN.test(lines[index])
      ) break
      paragraph.push(lines[index].trim())
      index += 1
    }
    blocks.push({ type: 'paragraph', inline: parseMarkdownInline(paragraph.join(' ')) })
  }
  return blocks
}
