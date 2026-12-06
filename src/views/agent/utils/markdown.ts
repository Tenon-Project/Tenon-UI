const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const stripRawHtmlOutsideCode = (source: string) => {
  const lines = String(source || '').replace(/\r\n/g, '\n').split('\n')
  let inCodeFence = false
  return lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence
      return line
    }
    if (inCodeFence) return line
    return line
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
  }).join('\n')
}

interface MarkdownRenderOptions {
  streaming?: boolean
}

const normalizeStreamingMarkdownSource = (source: string, options: MarkdownRenderOptions = {}) => {
  let normalized = String(source || '').replace(/\r\n/g, '\n')
  if (!options.streaming) return normalized

  return normalized
    .replace(/([^\n])[^\S\n]*-{2,}[^\S\n]*(#{1,6})(?=\S)/g, '$1\n$2 ')
    .replace(/([。.!?！？；;])[^\S\n]*(#{1,6})(?=\S)/g, '$1\n$2 ')
    .replace(/([^\n#])[^\S\n]*(#{2,6})(?=[^\s#])/g, '$1\n$2 ')
    .replace(/^(#{1,6})(?=[^\s#])/gm, '$1 ')
    .replace(/^(#{1,6}\s+)(摘要\s*(?:[\(（][^)）]+[\)）])?)(?=\S)/gm, '$1$2\n')
    .replace(/^(#{1,6}\s+)(目录\s*(?:[\(（][^)）]+[\)）])?)(?=\S)/gm, '$1$2\n')
    .replace(/([^\n])\s+(\d+(?:\.\d+)+(?=[\u4e00-\u9fffA-Za-z]))/g, '$1\n$2')
    .replace(/([^\n])\s*(\d{1,2}\.(?!\d)(?=\S))/g, '$1\n$2')
}

const renderInlineMarkdown = (value: string, options: MarkdownRenderOptions = {}) => {
  let rendered = escapeHtml(value)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')

  if (!options.streaming) return rendered

  return rendered
    .replace(/`([^`<]+)$/g, '<code>$1</code>')
    .replace(/\*\*([^\s*<][^*<]*)$/g, '<strong>$1</strong>')
    .replace(/\*([^\s*<][^*<]*)$/g, '<em>$1</em>')
}

const isTableSeparator = (line: string) => {
  const normalized = line.trim()
  return normalized.includes('|') && /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(normalized)
}

const isStreamingTableSeparator = (line: string, options: MarkdownRenderOptions = {}) => {
  if (!options.streaming) return false
  const normalized = line.trim()
  return normalized.includes('|') && /^\|?\s*:?-{1,}:?\s*(\|\s*:?-{0,}:?\s*)*\|?$/.test(normalized)
}

const isTableDivider = (line: string, options: MarkdownRenderOptions = {}) => (
  isTableSeparator(line) || isStreamingTableSeparator(line, options)
)

const splitTableRow = (line: string) => line
  .trim()
  .replace(/^\|/, '')
  .replace(/\|$/, '')
  .split('|')
  .map((cell) => cell.trim())

const isTableHeader = (line: string) => splitTableRow(line).length > 1

const isUnorderedListLine = (line: string, options: MarkdownRenderOptions = {}) => (
  options.streaming ? /^[-*](?:\s+|$)/.test(line) : /^[-*]\s+/.test(line)
)

const isOrderedListLine = (line: string, options: MarkdownRenderOptions = {}) => (
  options.streaming ? /^\d+\.(?!\d)(?:\s+|$|(?=\S))/.test(line) : /^\d+\.\s+/.test(line)
)

const isBlockquoteLine = (line: string) => /^>\s?/.test(line)

const isBlockStart = (line: string, nextLine = '', options: MarkdownRenderOptions = {}) => (
  /^#{1,6}\s+/.test(line) ||
  /^```/.test(line) ||
  isUnorderedListLine(line, options) ||
  isOrderedListLine(line, options) ||
  isBlockquoteLine(line) ||
  (line.includes('|') && isTableHeader(line) && isTableDivider(nextLine, options))
)

const renderTable = (headerLine: string, rows: string[], options: MarkdownRenderOptions = {}) => {
  const headers = splitTableRow(headerLine)
  const body = rows.map((row) => {
    const cells = splitTableRow(row)
    return `<tr>${headers.map((_, index) => `<td>${renderInlineMarkdown(cells[index] || '', options)}</td>`).join('')}</tr>`
  }).join('')
  return `<div class="markdown-table-wrap"><table><thead><tr>${headers.map((cell) => `<th>${renderInlineMarkdown(cell, options)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`
}

const renderListItem = (item: string, options: MarkdownRenderOptions = {}) => {
  const task = item.match(/^\[( |x|X)\]\s*(.*)$/)
  if (!task) return `<li>${renderInlineMarkdown(item, options)}</li>`
  const checked = task[1].toLowerCase() === 'x' ? ' checked' : ''
  return `<li class="markdown-task-item"><input type="checkbox" disabled${checked}>${renderInlineMarkdown(task[2], options)}</li>`
}

export const renderMarkdown = (source: string, options: MarkdownRenderOptions = {}) => {
  const lines = stripRawHtmlOutsideCode(normalizeStreamingMarkdownSource(source, options)).split('\n')
  const blocks: string[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index] || ''
    const trimmed = line.trim()
    const nextLine = lines[index + 1] || ''

    if (!trimmed) {
      index += 1
      continue
    }

    if (options.streaming && /^#{1,6}$/.test(trimmed)) {
      index += 1
      continue
    }

    if (/^```/.test(trimmed)) {
      const language = trimmed.replace(/^```/, '').trim()
      const codeLines: string[] = []
      index += 1
      while (index < lines.length && !/^```/.test((lines[index] || '').trim())) {
        codeLines.push(lines[index] || '')
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push(`<pre><code data-lang="${escapeHtml(language)}">${escapeHtml(codeLines.join('\n'))}</code></pre>`)
      continue
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (heading) {
      const level = Math.min(heading[1].length + 2, 6)
      blocks.push(`<h${level}>${renderInlineMarkdown(heading[2], options)}</h${level}>`)
      index += 1
      continue
    }

    if (trimmed.includes('|') && isTableHeader(trimmed) && isTableDivider(nextLine, options)) {
      const tableRows: string[] = []
      index += 2
      while (index < lines.length && (lines[index] || '').trim().includes('|')) {
        tableRows.push(lines[index] || '')
        index += 1
      }
      blocks.push(renderTable(trimmed, tableRows, options))
      continue
    }

    if (isBlockquoteLine(trimmed)) {
      const quoteLines: string[] = []
      while (index < lines.length && isBlockquoteLine((lines[index] || '').trim())) {
        quoteLines.push((lines[index] || '').trim().replace(/^>\s?/, ''))
        index += 1
      }
      blocks.push(`<blockquote>${renderMarkdown(quoteLines.join('\n'), options)}</blockquote>`)
      continue
    }

    if (isUnorderedListLine(trimmed, options)) {
      const items: string[] = []
      while (index < lines.length && isUnorderedListLine((lines[index] || '').trim(), options)) {
        items.push((lines[index] || '').trim().replace(/^[-*](?:\s+)?/, ''))
        index += 1
      }
      blocks.push(`<ul>${items.map((item) => renderListItem(item, options)).join('')}</ul>`)
      continue
    }

    if (isOrderedListLine(trimmed, options)) {
      const items: string[] = []
      while (index < lines.length && isOrderedListLine((lines[index] || '').trim(), options)) {
        items.push((lines[index] || '').trim().replace(/^\d+\.(?:\s+)?/, ''))
        index += 1
      }
      blocks.push(`<ol>${items.map((item) => renderListItem(item, options)).join('')}</ol>`)
      continue
    }

    const paragraph: string[] = [trimmed]
    index += 1
    while (
      index < lines.length &&
      (lines[index] || '').trim() &&
      !isBlockStart((lines[index] || '').trim(), lines[index + 1] || '', options)
    ) {
      paragraph.push((lines[index] || '').trim())
      index += 1
    }
    blocks.push(`<p>${paragraph.map((item) => renderInlineMarkdown(item, options)).join('<br>')}</p>`)
  }

  return blocks.join('')
}
