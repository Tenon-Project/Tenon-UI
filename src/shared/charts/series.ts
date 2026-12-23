/**
 * 图表数据的中性工具函数。
 *
 * 这些函数不依赖任何图表库，只负责把原始数据整理成序列所需的形状，
 * 供宿主与插件图表共用。
 */

/** 单个数据点：普通数值，或时间轴上的 `[时间戳, 数值]`。 */
export type ChartPoint = number | null | readonly [number, number | null]

/** 带数值序列的最小结构，兼容任意附加字段。 */
export interface ValueSeries {
  data: readonly ChartPoint[]
}

/**
 * 裁剪滚动窗口，保证标签与各序列长度一致且不超过上限。
 *
 * 实时图表以追加方式累积数据点，这里负责把超出窗口部分从头部移除，
 * 并返回新的数组，避免调用方共享可变引用。
 *
 * @param labels 横轴标签序列。
 * @param series 需要一并裁剪的数据序列。
 * @param max 保留的最大点数量。
 * @returns 裁剪后的标签与序列（按传入顺序）。
 */
export function trimWindow<T extends ValueSeries>(
  labels: readonly string[],
  series: readonly T[],
  max: number,
): { labels: string[]; series: T[] } {
  if (max <= 0) {
    return { labels: [], series: series.map(item => ({ ...item, data: [] }) as T) }
  }
  const nextLabels = labels.slice(-max)
  const nextSeries = series.map(item => ({ ...item, data: item.data.slice(-max) }) as T)
  return { labels: nextLabels, series: nextSeries }
}

/**
 * 把 ISO 字符串（含纳秒精度小数）、Unix 秒/毫秒或 Date 解析为毫秒时间戳。
 *
 * @param raw 原始时间值。
 * @returns Unix 毫秒时间戳；无法解析时返回 null。
 */
export function parseChartTimestampMs(raw: string | number | Date | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  if (raw instanceof Date) {
    const ms = raw.getTime()
    return Number.isNaN(ms) ? null : ms
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null
    return Math.abs(raw) < 1e12 ? Math.round(raw * 1000) : Math.round(raw)
  }
  const trimmed = String(raw).trim()
  if (!trimmed) return null
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const numeric = Number(trimmed)
    if (!Number.isFinite(numeric)) return null
    return Math.abs(numeric) < 1e12 ? Math.round(numeric * 1000) : Math.round(numeric)
  }
  // 截断超过毫秒精度的小数位（如 Go/TDengine 纳秒时间戳），保证各浏览器 Date.parse 行为一致。
  const normalized = trimmed.replace(/(\.\d{3})\d+/, '$1')
  const parsed = Date.parse(normalized)
  return Number.isNaN(parsed) ? null : parsed
}

function formatLocalHms(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/**
 * 把实时监控或遥测时间戳格式化为本地 `HH:mm:ss` 标签。
 *
 * 避免在坐标轴与 tooltip 上直接暴露 `2026-12-21T05:03:14.914139606Z` 之类原始 ISO 串；
 * 已经是 `HH:mm:ss` 或非时间展示文案时原样返回。
 */
export function formatChartTimeLabel(raw: string | number | Date | null | undefined): string {
  if (raw === null || raw === undefined) return ''
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return ''
    if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed
  }
  const ms = parseChartTimestampMs(raw)
  if (ms === null) return typeof raw === 'string' ? raw.trim() : ''
  return formatLocalHms(new Date(ms))
}

/**
 * 把标签与数值序列转成时间轴可用的 `[毫秒时间戳, 数值]` 点。
 *
 * ECharts 的 time 轴要求数据点是时间戳与值的二元组；无法解析的时间标签
 * 会被跳过，避免图上出现断点错位。
 *
 * @param labels 时间标签序列（ISO 8601 或可被 Date 解析的字符串）。
 * @param values 与标签一一对应的数值序列。
 * @returns 时间轴数据点数组。
 */
export function toTimePairs(
  labels: readonly string[],
  values: readonly (number | null)[],
): [number, number | null][] {
  const pairs: [number, number | null][] = []
  labels.forEach((label, index) => {
    const timestamp = parseChartTimestampMs(label)
    if (timestamp === null) return
    pairs.push([timestamp, values[index] ?? null])
  })
  return pairs
}

/**
 * 严格的时间标签判定。
 *
 * `Date.parse` 对 `06/11` 这类简写会解析成 2001 年，直接用它做探测会让
 * 类目标签被误判成时间轴。这里要求标签必须带年份或明确的 ISO 结构。
 */
const TIME_LABEL_PATTERN = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?/

/**
 * 判断时间标签能否被解析为时间轴数据点。
 *
 * 后端可能返回格式化过的展示文案而非 ISO 时间，此时图表需要退回类目轴，
 * 因此在使用 time 轴前必须先确认标签可解析。
 *
 * @param labels 待检查的标签序列。
 * @returns 全部标签均可解析时返回 true；空数组返回 false。
 */
export function supportsTimeAxis(labels: readonly string[]): boolean {
  if (labels.length === 0) return false
  return labels.every(label => TIME_LABEL_PATTERN.test(String(label)) && !Number.isNaN(Date.parse(label)))
}
