import type { Line, TextStyleSpan } from './types'

const encoder = new TextEncoder()
export const MAX_DISPLAY_SEGMENT_BYTES = 32 * 1024

/** Segment already decoded display-only text without splitting a UTF-8 code point. */
export function segmentLogLine(line: Line, maxBytes = MAX_DISPLAY_SEGMENT_BYTES): Line[] {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 4) throw new Error('Invalid segment size')
  if (encoder.encode(line.text).length <= maxBytes) return [line]
  const out: Line[] = []
  let start = 0, end = 0, bytes = 0, total = 0
  const byteBase = BigInt(line.segmentStart)
  function emit() {
    if (end <= start) return
    const segmentStart = String(byteBase + BigInt(total))
    const styles: TextStyleSpan[] | undefined = line.styles?.flatMap(span => {
      const a = Math.max(start, span.start), b = Math.min(end, span.end)
      return a < b ? [{ ...span, start: a - start, end: b - start }] : []
    })
    out.push({ ...line, key: JSON.stringify([line.key, segmentStart]), text: line.text.slice(start, end), segmentStart, continued: out.length > 0 || line.continued, styles })
    total += bytes
    start = end
    bytes = 0
  }
  for (const char of line.text) {
    const cp = char.codePointAt(0)!
    const n = cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4
    if (bytes + n > maxBytes) emit()
    bytes += n
    end += char.length
  }
  emit()
  return out
}
