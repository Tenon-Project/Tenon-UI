/** 公共日志查看器契约（对齐 docs/business-log-storage/viewer.md）。 */

export type Offset = string
export type Coverage = 'complete' | 'pending_only' | 'partial'
export type HistoryStatus = 'full' | 'excerpt' | 'uncollected' | 'unmigrated' | 'incomplete' | 'unknown'

export interface Position {
  executionId: string
  stream: string
  lineStart: Offset
  refreshIndex: number
}

export interface TextStyleSpan {
  start: number
  end: number
  fg?: string
  bg?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
}

export interface Line extends Position {
  key: string
  seqStart: Offset
  seqEnd: Offset
  text: string
  time?: string
  segmentStart: Offset
  continued?: boolean
  groupKey?: string
  match?: { start: Offset; end: Offset; displayRanges?: readonly [number, number][] }
  styles?: readonly TextStyleSpan[]
  kind: 'text' | 'gap' | 'stage'
}

export interface Filter {
  stream?: string
  from?: string
  to?: string
}

export interface Query extends Filter {
  direction: 'tail' | 'older' | 'newer'
  cursor?: string
  limit: number
}

export interface Page {
  items: readonly Line[]
  nextCursor: string | null
  coverage: Coverage
  epoch: string
  asOf: string
  history: HistoryStatus
}

export type LiveEvent =
  | { type: 'upsert'; lines: readonly Line[] }
  | { type: 'snapshot'; lines: readonly Line[]; nextCursor: string | null; coverage: Coverage; history: HistoryStatus }
  | { type: 'connection'; state: 'ready' | 'lost' | 'reconnected' }
  | { type: 'end'; finalSeq?: Offset }
  | { type: 'revoked' }

export interface SearchUpdate {
  state: 'queued' | 'running' | 'completed' | 'cancelled' | 'failed'
  added: readonly Line[]
  scannedBytes: Offset
  totalBytes: Offset | null
  matched: Offset
  errorCode?: string
}

export interface LogSource {
  page(q: Query, signal: AbortSignal): Promise<Page>
  subscribe?(onEvent: (event: LiveEvent) => void, filter?: Filter): () => void
  search?(
    q: Query & { keyword: string },
    signal: AbortSignal,
    onUpdate: (update: SearchUpdate) => void,
  ): Promise<Page>
  context?(p: Position & { before: number; after: number; byteStart?: Offset }, signal: AbortSignal): Promise<Page>
  export?(filter: Filter & { keyword?: string }, signal: AbortSignal): Promise<void>
}

export interface StreamOption {
  value: string
  label: string
}

export interface LogViewerProps {
  resourceKey: string
  source: LogSource
  streams: readonly StreamOption[]
  finished: boolean
  compact?: boolean
  followOnOpen?: boolean
  wrap?: boolean
  collapseProgress?: boolean
  allowCopy?: boolean
  allowExport?: boolean
}

export function compareOffsets(a: Offset, b: Offset): number {
  try {
    const ba = BigInt(a)
    const bb = BigInt(b)
    if (ba < bb) return -1
    if (ba > bb) return 1
    return 0
  } catch {
    return a.localeCompare(b)
  }
}
