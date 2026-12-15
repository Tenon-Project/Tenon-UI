export interface SkeletonHeaderLike {
  key?: string
  title?: string
  width?: string | number
  minWidth?: string | number
  [prop: string]: unknown
}

function toCssTrack(header: SkeletonHeaderLike, index: number): string {
  const rawWidth = header.width
  if (typeof rawWidth === 'number' && rawWidth > 0) return `${rawWidth}px`
  if (typeof rawWidth === 'string' && rawWidth.trim()) return rawWidth.trim()
  const rawMin = header.minWidth
  if (typeof rawMin === 'number' && rawMin > 0) return `minmax(${rawMin}px, 1.4fr)`
  if (typeof rawMin === 'string' && rawMin.trim()) return `minmax(${rawMin.trim()}, 1.4fr)`
  return index === 0 ? 'minmax(140px, 1.6fr)' : 'minmax(90px, 1fr)'
}

/**
 * 将 Vuetify 表格 headers 定义映射为与真实表头一致的 CSS grid-template-columns 轨道数组。
 */
export function buildSkeletonColumnWidths(
  headers: readonly SkeletonHeaderLike[],
  options: { selectable?: boolean; expandable?: boolean } = {},
): string[] {
  const tracks: string[] = []
  if (options.selectable) tracks.push('48px')
  headers.forEach((header, idx) => {
    tracks.push(toCssTrack(header, idx))
  })
  if (options.expandable) tracks.push('48px')
  return tracks
}
