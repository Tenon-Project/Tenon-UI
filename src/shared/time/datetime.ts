export type DateTimeValue = string | number | Date | null | undefined

export interface BrowserDateTimeFormatOptions extends Intl.DateTimeFormatOptions {
  locale?: string | string[]
}

const DEFAULT_FORMAT: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
}

export function browserTimeZone(): string | undefined {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export function parseDateTime(value: DateTimeValue): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  if (value === null || value === undefined || value === '') return null

  const normalized = typeof value === 'string'
    ? value.trim().replace(/(\.\d{3})\d+/, '$1')
    : value
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function formatBrowserDateTime(
  value: DateTimeValue,
  options: BrowserDateTimeFormatOptions = {},
): string | null {
  const date = parseDateTime(value)
  if (!date) return null

  const { locale, ...formatOptions } = options
  return new Intl.DateTimeFormat(locale, {
    ...DEFAULT_FORMAT,
    ...formatOptions,
    timeZone: browserTimeZone(),
  }).format(date)
}

export function displayBrowserDateTime(value: DateTimeValue, fallback = '-'): string {
  return formatBrowserDateTime(value) ?? fallback
}

export function formatBrowserDateTimeInput(value: DateTimeValue): string {
  const date = parseDateTime(value)
  if (!date) return ''

  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

/** Converts a browser-local datetime input to an explicit UTC instant for APIs. */
export function browserDateTimeInputToApi(value: string | null | undefined): string | null {
  return browserDateTimeInputToInstant(value)
}

/** ``datetime-local`` 输入的本地时间解析结果。 */
export type LocalDateTimeParseFailureReason = 'empty' | 'invalid' | 'nonexistent'

export interface LocalDateTimeParseSuccess {
  ok: true
  /** 该本地时间对应的真实时刻。 */
  instant: Date
  /** 该本地时间在夏令时回拨处出现了两次，已按较早时刻解析。 */
  ambiguous: boolean
}

export interface LocalDateTimeParseFailure {
  ok: false
  reason: LocalDateTimeParseFailureReason
}

export type LocalDateTimeParseResult = LocalDateTimeParseSuccess | LocalDateTimeParseFailure

const LOCAL_DATE_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/

const offsetMinutesAt = (instantMs: number): number => -new Date(instantMs).getTimezoneOffset()

/**
 * 采样该日期前后半年内出现过的全部 UTC 偏移（分钟）。
 *
 * @param year 年份
 * @param month 月份（1-12）
 * @returns 去重后的偏移集合
 */
const offsetsAround = (year: number, month: number): number[] => {
  const offsets = new Set<number>()
  for (let shift = -6; shift <= 6; shift += 1) {
    offsets.add(offsetMinutesAt(Date.UTC(year, month - 1 + shift, 15, 12, 0, 0)))
  }
  return [...offsets]
}

/**
 * 把 ``datetime-local`` 的本地时间解析为真实时刻，并显式处理夏令时边界。
 *
 * 夏令时跳过的时段（例如 02:30 不存在）返回 ``nonexistent``，由调用方提示用户重填；
 * 夏令时回拨造成重复一次的时刻返回两个候选并取较早的那个，避免编辑其他字段时
 * 过期时刻被静默平移。
 *
 * @param value ``datetime-local`` 控件的值，可带秒
 * @returns 解析结果，失败时给出原因
 */
export function parseBrowserDateTimeInput(
  value: string | null | undefined,
): LocalDateTimeParseResult {
  const raw = (value ?? '').trim()
  if (!raw) {
    return { ok: false, reason: 'empty' }
  }
  const match = LOCAL_DATE_TIME_PATTERN.exec(raw)
  if (!match) {
    // 兼容后端已有的非 ``T`` 分隔时间串（如 ``2026-07-14 08:00:00``）。
    const fallback = parseDateTime(raw)
    return fallback
      ? { ok: true, instant: fallback, ambiguous: false }
      : { ok: false, reason: 'invalid' }
  }

  const [year, month, day, hour, minute] = [1, 2, 3, 4, 5].map((index) => Number(match[index]))
  const second = Number(match[6] ?? 0)
  const inRange = month >= 1 && month <= 12 && day >= 1 && day <= 31
    && hour <= 23 && minute <= 59 && second <= 59
  if (!inRange) {
    return { ok: false, reason: 'invalid' }
  }

  const rounded = new Date(year, month - 1, day, hour, minute, second, 0)
  if (
    rounded.getFullYear() !== year
    || rounded.getMonth() !== month - 1
    || rounded.getDate() !== day
  ) {
    return { ok: false, reason: 'invalid' }
  }
  if (rounded.getHours() !== hour || rounded.getMinutes() !== minute) {
    return { ok: false, reason: 'nonexistent' }
  }

  const wallMs = Date.UTC(year, month - 1, day, hour, minute, second)
  const candidates = new Set<number>()
  // 一次性采样前后半年内的偏移：夏令时区在回拨处存在两个合法偏移，
  // 只按当前猜测的偏移试探会漏掉其中一个，从而把重复时刻误判为唯一。
  for (const offset of offsetsAround(year, month)) {
    const instantMs = wallMs - offset * 60_000
    if (offsetMinutesAt(instantMs) === offset) {
      candidates.add(instantMs)
    }
  }
  if (candidates.size === 0) {
    return { ok: false, reason: 'nonexistent' }
  }
  const instants = [...candidates].sort((left, right) => left - right)
  return {
    ok: true,
    instant: new Date(instants[0]),
    ambiguous: instants.length > 1,
  }
}

/**
 * 把 ``datetime-local`` 输入转换为 API 使用的 UTC 时刻。
 *
 * 本地时间不存在于当前时区（夏令时跳过）时返回 ``null``，调用方应据此判定为输入错误，
 * 不要当成"清空过期时间"。
 *
 * @param value ``datetime-local`` 控件的值
 * @returns ISO 8601 UTC 时间戳；无法解析时返回 null
 */
export function browserDateTimeInputToInstant(value: string | null | undefined): string | null {
  const parsed = parseBrowserDateTimeInput(value)
  return parsed.ok ? parsed.instant.toISOString() : null
}
