/**
 * 节点资产清单中加速器条目的展示格式化。
 *
 * 清单同时承载 NVIDIA、海光 DCU、AMD、瑞芯微 NPU 等厂商设备，字段完整度
 * 各不相同：旧版节点只上报 name/memory_mib/driver_version，新版会带 vendor
 * 与架构。这里统一收敛为可读文案，缺失字段自动省略而不是显示占位符。
 */

/** 无可用数据时展示的占位符，与页面其余资源列保持一致。 */
export const ACCELERATOR_PLACEHOLDER = '—'

export function acceleratorMemoryPercent(memory?: { used?: number; total?: number }): number | null {
  const { used, total } = memory ?? {}
  if (typeof used !== 'number' || !Number.isFinite(used) || used < 0 ||
      typeof total !== 'number' || !Number.isFinite(total) || total <= 0 || used > total) return null
  return Math.round(used / total * 1000) / 10
}

/** 单条加速器原始记录中可能出现的展示字段。 */
interface AcceleratorRecord {
  name?: unknown
  vendor?: unknown
  architecture?: unknown
  accelerator_backend?: unknown
}

/**
 * 运行时栈标识到可读名称的映射。
 *
 * 后端只做长度校验、不限制取值，因此未收录的标识必须原样展示而不是丢弃，
 * 否则新厂商接入后界面会显示空白。
 */
const BACKEND_LABELS: Record<string, string> = {
  cuda: 'CUDA',
  hip: 'HIP',
  rocm: 'ROCm',
  rknn: 'RKNN',
  cann: 'CANN',
}

/**
 * 生成单个加速器的展示文案：厂商 + 型号（+ 架构）。
 *
 * 避免重复拼接：型号已包含厂商名时不再前置厂商；架构代号与型号相同时
 * 不再追加大括号，例如海光 DCU 的型号与代际都是 BW。
 *
 * @param item 原始清单条目，字符串条目原样返回
 * @returns 展示文案；无法识别时返回空串
 */
export function acceleratorLabel(item: unknown): string {
  if (typeof item === 'string') return item
  if (!item || typeof item !== 'object') return ''
  const record = item as AcceleratorRecord
  const name = typeof record.name === 'string' ? record.name.trim() : ''
  const vendor = typeof record.vendor === 'string' ? record.vendor.trim() : ''
  const architecture = typeof record.architecture === 'string' ? record.architecture.trim() : ''
  const base = name || vendor
  if (!base) return ''
  const withVendor = vendor && !base.toLowerCase().includes(vendor.toLowerCase())
    ? `${vendor} ${base}`
    : base
  return architecture && !withVendor.toLowerCase().includes(architecture.toLowerCase())
    ? `${withVendor}（${architecture}）`
    : withVendor
}

/**
 * 把运行时栈标识转换为展示名称，例如 ``rknn`` → ``RKNN``。
 *
 * @param value 运行时栈标识
 * @returns 展示名称；缺失或非法时返回空串
 */
export function acceleratorBackendLabel(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return ''
  return BACKEND_LABELS[text.toLowerCase()] ?? text
}

/**
 * 生成节点加速器摘要：使用率与设备数量。
 *
 * 后端在未采集到使用率时返回空串（例如读不到 debugfs 的 NPU），此时只显示
 * 设备数量，避免把「未采集」显示成「0%」。
 *
 * @param count 设备数量
 * @param usage 平均使用率文案，例如 ``"42%"``；未采集时为空串
 * @returns 摘要文案；无设备时返回占位符
 */
export function acceleratorSummaryLabel(count: unknown, usage: unknown): string {
  const deviceCount = typeof count === 'number' && Number.isFinite(count) && count > 0 ? count : 0
  if (!deviceCount) return ACCELERATOR_PLACEHOLDER
  const text = typeof usage === 'string' ? usage.trim() : ''
  return text ? `${text} · ${deviceCount}` : String(deviceCount)
}

/**
 * 生成加速器图表序列的稳定键。
 *
 * 优先使用后端下发的 uuid（同一节点的设备标识稳定且唯一）；缺失时退回
 * 「厂商 + 类型 + 索引」。只用名称会让同型号的多张卡合并成一条线，后续
 * 设备的读数永远画不出来。
 *
 * @param item 加速器条目
 * @returns 序列键；无法识别时返回空串
 */
export function acceleratorSeriesKey(item: unknown): string {
  if (!item || typeof item !== 'object') return ''
  const record = item as { uuid?: unknown; name?: unknown; vendor?: unknown; type?: unknown; index?: unknown }
  const uuid = typeof record.uuid === 'string' ? record.uuid.trim() : ''
  if (uuid) return uuid
  if (typeof record.index === 'number' && Number.isFinite(record.index)) {
    const vendor = typeof record.vendor === 'string' ? record.vendor.trim() : ''
    const type = typeof record.type === 'string' ? record.type.trim() : ''
    return `${vendor} ${type} ${record.index}`.trim()
  }
  return typeof record.name === 'string' ? record.name.trim() : ''
}

/**
 * 汇总各厂商设备数量，例如 ``Hygon × 8`` 或 ``NVIDIA × 4、AMD × 2``。
 *
 * @param value 加速器清单
 * @returns 厂商汇总文案；无厂商信息时返回空串
 */
export function acceleratorVendorSummary(value: unknown): string {
  if (!Array.isArray(value) || !value.length) return ''
  const counts = new Map<string, number>()
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const vendor = (item as AcceleratorRecord).vendor
    const text = typeof vendor === 'string' ? vendor.trim() : ''
    if (!text) continue
    counts.set(text, (counts.get(text) ?? 0) + 1)
  }
  return [...counts.entries()].map(([vendor, count]) => `${vendor} × ${count}`).join('、')
}
