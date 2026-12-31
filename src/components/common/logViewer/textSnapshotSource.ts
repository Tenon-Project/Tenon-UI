import type { HistoryStatus, Line, LogSource, Page } from './types'
import { parseAnsiLine } from './ansiParser'
import { segmentLogLine } from './segments'

interface SnapshotOptions {
  executionId: string
  stream: string
  epoch: string
  text: string
  history: HistoryStatus
}

/** A resource-bound read-only snapshot. Paging never appends data from another revision. */
export function createTextSnapshotSource(options: SnapshotOptions): LogSource {
  const { executionId, stream, epoch, text, history } = options
  const encoder = new TextEncoder()
  const lines: Line[] = []
  const rawLines = text ? text.split('\n') : []
  if (text.endsWith('\n')) rawLines.pop()
  let offset = 0
  rawLines.forEach((raw, index) => {
    const lineStart = String(offset)
    const hasNewline = index < rawLines.length - 1 || text.endsWith('\n')
    offset += encoder.encode(raw).length + Number(hasNewline)
    const decoded = parseAnsiLine(hasNewline && raw.endsWith('\r') ? raw.slice(0, -1) : raw)
    lines.push(...segmentLogLine({
      key: JSON.stringify([executionId, stream, epoch, lineStart]),
      executionId,
      stream,
      lineStart,
      refreshIndex: 0,
      segmentStart: lineStart,
      seqStart: String(index),
      seqEnd: String(index),
      text: decoded.text, styles: decoded.styles,
      kind: 'text',
    }))
  })
  const asOf = new Date().toISOString()
  return {
    async page(query, signal): Promise<Page> {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      const limit = Math.max(1, Math.floor(query.limit))
      if (query.stream && query.stream !== stream) {
        return { items: [], nextCursor: null, coverage: 'complete', epoch, asOf, history }
      }
      let boundary = query.direction === 'newer' ? 0 : lines.length
      if (query.cursor !== undefined) {
        const decoded: unknown = JSON.parse(query.cursor)
        if (!Array.isArray(decoded) || decoded[0] !== epoch || !Number.isSafeInteger(decoded[1]) || decoded[1] < 0 || decoded[1] > lines.length) {
          throw new Error('Invalid snapshot cursor')
        }
        boundary = decoded[1]
      }
      const newer = query.direction === 'newer'
      const start = newer ? boundary : Math.max(0, boundary - limit)
      const end = newer ? Math.min(lines.length, boundary + limit) : boundary
      const next = newer ? (end < lines.length ? end : null) : (start > 0 ? start : null)
      return {
        items: lines.slice(start, end),
        nextCursor: next === null ? null : JSON.stringify([epoch, next]),
        coverage: 'complete',
        epoch,
        asOf,
        history,
      }
    },
  }
}
