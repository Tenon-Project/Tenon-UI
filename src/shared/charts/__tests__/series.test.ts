import { describe, expect, it } from 'vitest'

import { formatChartTimeLabel, parseChartTimestampMs, supportsTimeAxis, toTimePairs, trimWindow } from '../series'

describe('trimWindow', () => {
  it('keeps the newest points and trims labels together with the series', () => {
    const trimmed = trimWindow(
      ['a', 'b', 'c', 'd'],
      [{ data: [1, 2, 3, 4] }, { data: [5, 6, 7, 8] }],
      2,
    )

    expect(trimmed.labels).toEqual(['c', 'd'])
    expect(trimmed.series[0].data).toEqual([3, 4])
    expect(trimmed.series[1].data).toEqual([7, 8])
  })

  it('returns the input unchanged when it already fits', () => {
    const trimmed = trimWindow(['a'], [{ data: [1] }], 30)

    expect(trimmed.labels).toEqual(['a'])
    expect(trimmed.series[0].data).toEqual([1])
  })

  it('preserves extra fields on each series', () => {
    const trimmed = trimWindow(['a', 'b'], [{ label: 'CPU', data: [1, 2] }], 5)

    expect(trimmed.series[0].label).toBe('CPU')
  })

  it('does not share array references with the caller', () => {
    const labels = ['a', 'b', 'c']
    const series = [{ data: [1, 2, 3] }]
    const trimmed = trimWindow(labels, series, 2)

    trimmed.labels.push('d')
    trimmed.series[0].data.push(4)

    expect(labels).toEqual(['a', 'b', 'c'])
    expect(series[0].data).toEqual([1, 2, 3])
  })

  it('empties everything when the window size is not positive', () => {
    const trimmed = trimWindow(['a'], [{ data: [1] }], 0)

    expect(trimmed.labels).toEqual([])
    expect(trimmed.series[0].data).toEqual([])
  })
})

describe('toTimePairs', () => {
  it('converts ISO labels into millisecond timestamp pairs', () => {
    const pairs = toTimePairs(
      ['2026-05-01T00:00:00+00:00', '2026-05-01T00:05:00+00:00'],
      [12, 34],
    )

    expect(pairs).toEqual([
      [Date.parse('2026-05-01T00:00:00+00:00'), 12],
      [Date.parse('2026-05-01T00:05:00+00:00'), 34],
    ])
  })

  it('skips labels that cannot be parsed as time', () => {
    const pairs = toTimePairs(['not-a-date', '2026-05-01T00:00:00+00:00'], [1, 2])

    expect(pairs).toHaveLength(1)
    expect(pairs[0][1]).toBe(2)
  })

  it('keeps null values so the chart renders a gap', () => {
    const pairs = toTimePairs(['2026-05-01T00:00:00+00:00'], [null])

    expect(pairs[0][1]).toBeNull()
  })
})

describe('supportsTimeAxis', () => {
  it('accepts a list of parseable timestamps', () => {
    expect(supportsTimeAxis(['2026-05-01T00:00:00+00:00', '2026-05-01T00:05:00+00:00'])).toBe(true)
  })

  it('rejects formatted display labels', () => {
    expect(supportsTimeAxis(['06/11', '06/12'])).toBe(false)
  })

  it('rejects an empty list', () => {
    expect(supportsTimeAxis([])).toBe(false)
  })
})

describe('formatChartTimeLabel', () => {
  it('formats nanosecond ISO timestamps as local HH:mm:ss', () => {
    const label = formatChartTimeLabel('2026-12-21T05:03:14.914139606Z')
    expect(label).toMatch(/^\d{2}:\d{2}:\d{2}$/)
    expect(label).not.toContain('T')
    expect(label).not.toContain('Z')
  })

  it('handles epoch seconds, epoch milliseconds, and pre-formatted HH:mm:ss', () => {
    expect(formatChartTimeLabel(1766293394)).toMatch(/^\d{2}:\d{2}:\d{2}$/)
    expect(formatChartTimeLabel(1766293394000)).toMatch(/^\d{2}:\d{2}:\d{2}$/)
    expect(formatChartTimeLabel('13:05:09')).toBe('13:05:09')
    expect(formatChartTimeLabel('')).toBe('')
    expect(formatChartTimeLabel(null)).toBe('')
  })

  it('parses nanosecond ISO timestamps into finite epoch milliseconds', () => {
    expect(parseChartTimestampMs('2026-12-21T05:03:14.914139606Z')).toBe(Date.parse('2026-12-21T05:03:14.914Z'))
  })
})
