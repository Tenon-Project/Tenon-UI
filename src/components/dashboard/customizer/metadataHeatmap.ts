export type HeatmapTimeRange = string | number | null | undefined

export interface MetadataHeatmapCell {
  key: string
  dayIndex: number
  hour: string
  value: number
  opacity: number
  selected: boolean
  peak: boolean
}

export interface MetadataHeatmapRow {
  label: string
  cells: MetadataHeatmapCell[]
}

export interface MetadataSelectedHeatmapCell extends MetadataHeatmapCell {
  day: string
}

export interface AuditHeatmapSelectPayload {
  cell: MetadataHeatmapCell
  rangeStart: string
  rangeEnd: string
}

export const HEATMAP_AXIS_HOURS = ['00', '06', '12', '18', '24'] as const
export const HEATMAP_LEGEND_OPACITIES = [0.15, 0.35, 0.55, 0.75, 1] as const

type HeatmapSummary = Record<string, unknown>

function isRecord(value: unknown): value is HeatmapSummary {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function matrixValue(row: unknown, index: number): unknown {
  if (Array.isArray(row)) return row[index]
  if (isRecord(row)) return row[String(index)]
  return undefined
}

export function resolveHeatmapSummary(summary: unknown, timeRange: HeatmapTimeRange = 7): HeatmapSummary {
  const root = isRecord(summary) ? summary : {}
  const ranges = root.ranges
  if (isRecord(ranges)) {
    const selected = ranges[String(timeRange || 7)]
    if (isRecord(selected)) return selected
  }
  return root
}

export function buildHeatmapRows(summary: HeatmapSummary, selectedKey = ''): MetadataHeatmapRow[] {
  const days = asArray(summary.days)
  const hours = asArray(summary.hours)
  const matrix = asArray(summary.matrix)
  const firstRow = asArray(matrix[0])
  const hourIndices = Array.from({ length: firstRow.length }, (_, index) => index)
  const normalized = matrix.map(row => hourIndices.map(sourceIndex => matrixValue(row, sourceIndex)))
  const max = Math.max(...normalized.flat().map(value => Number(value || 0)), 1)
  const requestedRow = Number(summary.highlight_row)
  const requestedColumn = Number(summary.highlight_column)
  const hasRequestedHighlight = Number.isInteger(requestedRow) && Number.isInteger(requestedColumn)
  const fallbackRow = normalized.findIndex(row => row.some(value => Number(value || 0) === max))
  const fallbackColumn = fallbackRow >= 0
    ? normalized[fallbackRow].findIndex(value => Number(value || 0) === max)
    : -1

  return normalized.map((row, index) => ({
    label: String(days[index] || `第 ${index + 1} 行`),
    cells: row.map((value, cellIndex) => {
      const sourceIndex = hourIndices[cellIndex]
      const hour = String(hours[sourceIndex] || String(sourceIndex).padStart(2, '0'))
      const key = `${index}:${sourceIndex}`
      const numericValue = Number(value || 0)
      return {
        key,
        dayIndex: index,
        hour,
        value: numericValue,
        opacity: Math.max(0.12, numericValue / max),
        selected: key === selectedKey,
        peak: hasRequestedHighlight
          ? index === requestedRow && sourceIndex === requestedColumn
          : index === fallbackRow && cellIndex === fallbackColumn,
      }
    }),
  }))
}

export function selectedHeatmapCell(rows: MetadataHeatmapRow[]): MetadataSelectedHeatmapCell | null {
  const cells = rows.flatMap(row => row.cells.map(cell => ({ ...cell, day: row.label })))
  return cells.find(cell => cell.selected)
    || cells.find(cell => cell.peak)
    || cells[0]
    || null
}

export function heatmapPeakHour(summary: HeatmapSummary): string {
  if (summary.active_period) return String(summary.active_period)
  const hours = asArray(summary.hours)
  const matrix = asArray(summary.matrix)
  const totals: Array<{ hour: unknown, total: number }> = hours.map((hour, index) => ({
    hour,
    total: matrix.reduce<number>((sum, row) => sum + Number(matrixValue(row, index) || 0), 0),
  }))
  totals.sort((a, b) => b.total - a.total)
  return totals[0]?.hour ? `${String(totals[0].hour)}:00` : '—'
}

export function heatmapToday(summary: HeatmapSummary): number {
  if (Number.isFinite(Number(summary.today_count))) {
    return Number(summary.today_count)
  }
  return 0
}

export function nextHeatmapHourLabel(hour: string | number): string {
  const value = Number(hour)
  if (!Number.isFinite(value)) return '—'
  return String((value + 1) % 24).padStart(2, '0')
}

export function auditHeatmapRange(summary: HeatmapSummary, timeRange: HeatmapTimeRange): Pick<AuditHeatmapSelectPayload, 'rangeStart' | 'rangeEnd'> {
  const rangeDays = Math.max(1, Number(summary.range_days || timeRange || 7))
  const now = Date.now()
  const rangeEnd = String(summary.range_end || new Date(now).toISOString())
  const rangeStart = String(summary.range_start || new Date(now - rangeDays * 24 * 60 * 60 * 1000).toISOString())
  return { rangeStart, rangeEnd }
}
