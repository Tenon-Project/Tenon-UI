/** Format actual byte counts; use IEC units for binary conversions. */
export function formatBinaryBytes(input: number | null | undefined, locale?: string): string {
  if (!Number.isFinite(input) || Number(input) <= 0) return '0 B'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB']
  let value = Number(input)
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index++
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: index ? 1 : 0 }).format(value)} ${units[index]}`
}
