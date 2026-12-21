/**
 * 图表字节单位自动换算工具。
 *
 * 大屏与监控图表传入的原始字节值动辄数十亿，直接拼接固定单位会得到
 * `122452008960MB` 这类不可读刻度；这里按同一序列集合的最大值选定统一单位，
 * 保证同一张图的坐标轴、图例与 tooltip 使用一致单位。
 */

/** 字节单位序列，按 1024 进制递增。 */
export const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const

/** 字节单位字面量类型。 */
export type ByteUnit = (typeof BYTE_UNITS)[number]

/** 一张图的统一字节刻度：原始值除以 divisor 后以 unit 展示。 */
export interface ByteScale {
  /** 换算除数。 */
  readonly divisor: number
  /** 展示单位。 */
  readonly unit: ByteUnit
}

/**
 * 根据最大字节绝对值选择统一展示单位。
 *
 * @param maxAbsBytes 数据集合中的最大字节绝对值；负数取绝对值，非有限值按 0 处理。
 * @returns 统一刻度。
 */
export function resolveByteScale(maxAbsBytes: number): ByteScale {
  const safeMax = Number.isFinite(maxAbsBytes) ? Math.abs(maxAbsBytes) : 0
  let index = 0
  let divisor = 1
  while (safeMax / divisor >= 1024 && index < BYTE_UNITS.length - 1) {
    divisor *= 1024
    index += 1
  }
  return { divisor, unit: BYTE_UNITS[index] }
}

/**
 * 把字节序列换算为统一单位下的数值，保留空值占位。
 *
 * @param values 原始字节序列。
 * @param scale 由 {@link resolveByteScale} 得到的统一刻度。
 * @returns 换算后的数值序列。
 */
export function scaleByteValues(
  values: readonly (number | null)[],
  scale: ByteScale,
): (number | null)[] {
  return values.map(value => (
    typeof value === 'number' && Number.isFinite(value) ? value / scale.divisor : null
  ))
}

/**
 * 格式化已换算的数值，去掉无意义的尾零。
 *
 * @param value 已除以刻度除数的数值。
 * @param fractionDigits 最多保留的小数位。
 * @returns 展示文本；非有限值返回 `-`。
 */
export function formatScaledByteValue(value: number, fractionDigits = 2): string {
  if (!Number.isFinite(value)) return '-'
  const factor = 10 ** fractionDigits
  return String(Math.round(value * factor) / factor)
}
