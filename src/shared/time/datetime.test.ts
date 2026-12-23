import { afterEach, describe, expect, it } from 'vitest'

import {
  browserDateTimeInputToApi,
  browserDateTimeInputToInstant,
  formatBrowserDateTime,
  formatBrowserDateTimeInput,
  parseBrowserDateTimeInput,
  parseDateTime,
} from './datetime'

describe('browser datetime helpers', () => {
  it('formats an aware API timestamp in the browser time zone', () => {
    const rendered = formatBrowserDateTime('2026-07-14T00:00:00Z', {
      locale: 'en-CA',
      timeZoneName: 'short',
    })

    expect(rendered).toBeTruthy()
    expect(rendered).not.toContain('Invalid')
  })

  it('keeps datetime-local controls in browser local time', () => {
    const value = formatBrowserDateTimeInput('2026-07-14T00:00:00Z')

    expect(value).toMatch(/^2026-07-\d{2}T\d{2}:\d{2}$/)
  })

  it('serializes browser-local datetime input as an explicit UTC instant', () => {
    const value = browserDateTimeInputToApi('2026-07-14T08:00:00')

    expect(value).toMatch(/^2026-07-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/)
  })

  it('does not turn invalid timestamps into an implicit current time', () => {
    expect(parseDateTime('not-a-date')).toBeNull()
    expect(formatBrowserDateTime('not-a-date')).toBeNull()
    expect(browserDateTimeInputToApi('not-a-date')).toBeNull()
  })

  it('normalizes PostgreSQL microsecond timestamps with explicit offset', () => {
    const parsed = parseDateTime('2026-12-22T16:48:39.073408+00:00')

    expect(parsed?.toISOString()).toBe('2026-12-22T16:48:39.073Z')
    expect(formatBrowserDateTime('2026-12-22T16:48:39.073408+00:00')).toMatch(/2026/)
  })
})

describe('parseBrowserDateTimeInput daylight-saving handling', () => {
  const originalTimeZone = process.env.TZ

  afterEach(() => {
    if (originalTimeZone === undefined) delete process.env.TZ
    else process.env.TZ = originalTimeZone
  })

  it('keeps the exact instant of a local time that is unambiguous', () => {
    process.env.TZ = 'America/New_York'

    const parsed = parseBrowserDateTimeInput('2026-07-14T08:00')

    expect(parsed).toEqual({ ok: true, instant: new Date('2026-07-14T12:00:00.000Z'), ambiguous: false })
  })

  it('rejects a local time skipped by the spring-forward transition', () => {
    process.env.TZ = 'America/New_York'

    // 2026-03-08 02:30 在纽约不存在：本地时钟从 02:00 直接跳到 03:00。
    expect(parseBrowserDateTimeInput('2026-03-08T02:30')).toEqual({ ok: false, reason: 'nonexistent' })
    expect(new Date(2026, 2, 8, 2, 30).getHours()).toBe(3)
  })

  it('resolves a duplicated local time to the earlier instant', () => {
    process.env.TZ = 'America/New_York'

    // 2026-11-01 01:30 出现两次（EDT 与 EST），按较早时刻即 EDT 保存。
    const parsed = parseBrowserDateTimeInput('2026-11-01T01:30')

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.ambiguous).toBe(true)
    expect(parsed.instant.toISOString()).toBe('2026-11-01T05:30:00.000Z')
  })

  it('classifies blank, malformed and impossible calendar values', () => {
    expect(parseBrowserDateTimeInput('')).toEqual({ ok: false, reason: 'empty' })
    expect(parseBrowserDateTimeInput('   ')).toEqual({ ok: false, reason: 'empty' })
    expect(parseBrowserDateTimeInput('2026-13-01T00:00')).toEqual({ ok: false, reason: 'invalid' })
    expect(parseBrowserDateTimeInput('2026-02-30T10:00')).toEqual({ ok: false, reason: 'invalid' })
    expect(parseBrowserDateTimeInput('2026-07-14T25:00')).toEqual({ ok: false, reason: 'invalid' })
  })

  it('does not turn a nonexistent local time into an empty expiry', () => {
    process.env.TZ = 'America/New_York'

    expect(browserDateTimeInputToInstant('2026-03-08T02:30')).toBeNull()
    expect(browserDateTimeInputToInstant('')).toBeNull()
  })

  it('still accepts backend style timestamps without the T separator', () => {
    process.env.TZ = 'UTC'

    expect(browserDateTimeInputToInstant('2026-07-14 08:00:00')).toBe('2026-07-14T08:00:00.000Z')
  })
})
