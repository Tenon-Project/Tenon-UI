/**
 * GPU 健康与拓扑展示的纯计算工具。
 *
 * 所有函数都不访问 Vue 响应式或浏览器 API，便于在单元测试中直接验证：
 * 拓扑布局、连线档位、ECC 展示与增量计算都只依赖入参。
 */
import type {
  GpuEccCounters,
  GpuHealthDevice,
  GpuHealthLevel,
  GpuTopology,
  GpuTopologyLink,
} from '@/shared/api/node_manager'

/** 健康等级对应的 Vuetify 语义色。 */
export type HealthTone = 'success' | 'warning' | 'error' | 'grey'

/** 拓扑连线档位，从高带宽到低带宽排列。 */
export type EdgeTier = 'nvlink' | 'pcie-high' | 'pcie' | 'system'

/** 单个拓扑节点在 SVG 中的位置。 */
export interface GraphNode {
  index: number
  label: string
  x: number
  y: number
  level: GpuHealthLevel
}

/** 一条拓扑连线在 SVG 中的绘制参数。 */
export interface GraphEdge {
  key: string
  source: number
  target: number
  kind: string
  linkCount: number
  tier: EdgeTier
  width: number
  dashed: boolean
  title: string
}

/** SVG 画布尺寸与绘制结果。 */
export interface GraphLayout {
  width: number
  height: number
  centerX: number
  centerY: number
  radius: number
  nodes: GraphNode[]
  edges: GraphEdge[]
}

const VIEW_WIDTH = 640
const VIEW_HEIGHT = 400
const NODE_RADIUS = 12
const MARGIN = 56

/** 后端 PCM 等占位符已被归一为 undefined，这里只处理真实数值。 */
const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/**
 * 把健康等级映射为语义色。
 *
 * `unknown` 单独用灰色：它表示“无法判断”（例如消费级卡不支持 ECC），
 * 与 `ok` 的“确认健康”含义不同，不能共用绿色。
 */
export function healthLevelTone(level: GpuHealthLevel | undefined): HealthTone {
  switch (level) {
    case 'ok':
      return 'success'
    case 'warning':
      return 'warning'
    case 'critical':
      return 'error'
    default:
      return 'grey'
  }
}

/** 原因码到 i18n 键的映射；未知原因码回退到通用文案。 */
export function reasonI18nKey(reason: string): string {
  const known = new Set([
    'ecc_uncorrected',
    'ecc_corrected_increased',
    'retired_pages_pending',
    'remapped_rows_failure',
    'nvlink_link_down',
    'throttle_active',
    'temperature_high',
    'power_near_limit',
  ])
  return known.has(reason) ? `node.control.gpu.reasons.${reason}` : 'node.control.gpu.reasons.unknown'
}

/**
 * 汇总 ECC 计数为可读的两个数字。
 *
 * 可纠正与不可纠正分别把 volatile 与 aggregate 相加——两者统计的是同一批
 * 错误的不同时间窗口，展示上合并比分行更直观，明细仍在下方逐项列出。
 */
export function formatEcc(ecc: GpuEccCounters | undefined): { corrected: number; uncorrected: number; available: boolean } {
  if (!ecc) return { corrected: 0, uncorrected: 0, available: false }
  const corrected =
    (isFiniteNumber(ecc.corrected_volatile) ? ecc.corrected_volatile : 0) +
    (isFiniteNumber(ecc.corrected_aggregate) ? ecc.corrected_aggregate : 0)
  const uncorrected =
    (isFiniteNumber(ecc.uncorrected_volatile) ? ecc.uncorrected_volatile : 0) +
    (isFiniteNumber(ecc.uncorrected_aggregate) ? ecc.uncorrected_aggregate : 0)
  return { corrected, uncorrected, available: true }
}

/** 把 ECC 增量渲染为带符号文案；无基线时返回空串而不是 +0。 */
export function eccDeltaLabel(delta: GpuHealthDevice['ecc_delta'] | undefined): string {
  if (!delta || !delta.comparable) return ''
  const parts: string[] = []
  if (delta.corrected > 0) parts.push(`+${delta.corrected}`)
  if (delta.uncorrected > 0) parts.push(`+${delta.uncorrected}`)
  return parts.join(' / ')
}

/**
 * 判定连线所属带宽档位。
 *
 * NVLink 的档位由链路数决定：`NV18` 表示 18 条链路捆绑，明显高于 `NV1`。
 * PCIe 与跨 NUMA 的 `SYS` 必须与 NVLink 明显区分，否则“卡间互联降级”在
 * 图上完全看不出来。
 */
export function edgeTier(kind: string | undefined): EdgeTier {
  const text = (kind ?? '').trim().toUpperCase()
  if (/^NV\d+$/.test(text)) return 'nvlink'
  if (text === 'PIX' || text === 'PXB') return 'pcie-high'
  if (text === 'PHB' || text === 'SOC') return 'pcie'
  return 'system'
}

/** 从 `NV12` 之类的档位解析链路数；非 NVLink 返回 0。 */
export function edgeLinkCount(kind: string | undefined): number {
  const text = (kind ?? '').trim().toUpperCase()
  const matched = /^NV(\d+)$/.exec(text)
  if (!matched) return 0
  const count = Number.parseInt(matched[1], 10)
  return Number.isFinite(count) ? count : 0
}

/** 连线宽度：档位决定基数，链路数做细分，保证 NVLink 视觉上压过 PCIe。 */
export function edgeWidth(kind: string | undefined): number {
  const tier = edgeTier(kind)
  if (tier === 'nvlink') {
    const links = edgeLinkCount(kind)
    // 1 条链路 2.4px，18 条链路约 5.4px，避免过粗压住节点。
    return Number((2.4 + Math.min(links, 18) * 0.17).toFixed(2))
  }
  if (tier === 'pcie-high') return 1.6
  if (tier === 'pcie') return 1.2
  return 1
}

/** 跨 NUMA 的系统级互连用虚线表示，与真实直连形成区分。 */
export function edgeDashed(kind: string | undefined): boolean {
  return edgeTier(kind) === 'system'
}

/**
 * 计算环形布局与连线。
 *
 * 节点等分圆周，让任意两块卡之间的连线长度一致——网状图在 8 卡全互联时
 * 才会对称可读。只有一块卡时居中，两块卡时左右并排。NIC 亲和不进图，
 * 避免卫星节点把主结构挤乱；精确数值由拓扑矩阵表兜底。
 *
 * @param topology 后端返回的拓扑；未解析出拓扑时为 null
 * @param levels 按 GPU 索引排列的健康等级，用于节点着色
 */
export function buildGraphLayout(
  topology: GpuTopology | null | undefined,
  levels: ReadonlyArray<GpuHealthLevel> = [],
): GraphLayout {
  const labels = topology?.labels ?? []
  const count = labels.length
  const centerX = VIEW_WIDTH / 2
  const centerY = VIEW_HEIGHT / 2
  const radius = Math.max(60, Math.min(VIEW_WIDTH, VIEW_HEIGHT) / 2 - MARGIN)

  const nodes: GraphNode[] = labels.map((label, index) => {
    if (count === 1) {
      return { index, label, x: centerX, y: centerY, level: levels[index] ?? 'unknown' }
    }
    if (count === 2) {
      const offset = radius * 0.75
      return {
        index,
        label,
        x: index === 0 ? centerX - offset : centerX + offset,
        y: centerY,
        level: levels[index] ?? 'unknown',
      }
    }
    // 从正上方开始顺时针排列，使 GPU0 始终位于顶部，便于跨节点对照。
    const angle = (2 * Math.PI * index) / count - Math.PI / 2
    return {
      index,
      label,
      x: Number((centerX + radius * Math.cos(angle)).toFixed(2)),
      y: Number((centerY + radius * Math.sin(angle)).toFixed(2)),
      level: levels[index] ?? 'unknown',
    }
  })

  const edges: GraphEdge[] = (topology?.links ?? [])
    .filter((link) => link.source < count && link.target < count && link.source !== link.target)
    .map((link) => toEdge(link, labels, radius))

  return {
    width: VIEW_WIDTH,
    height: VIEW_HEIGHT,
    centerX,
    centerY,
    radius,
    nodes,
    edges,
  }
}

/** 把一条拓扑连线路由为绘制参数。 */
function toEdge(link: GpuTopologyLink, labels: string[], radius: number): GraphEdge {
  const linkCount = link.link_count ?? edgeLinkCount(link.kind)
  const sourceLabel = labels[link.source] ?? `GPU${link.source}`
  const targetLabel = labels[link.target] ?? `GPU${link.target}`
  const key = `${link.source}-${link.target}`
  const suffix = linkCount > 0 ? `${linkCount}` : ''
  return {
    key,
    source: link.source,
    target: link.target,
    kind: link.kind,
    linkCount,
    tier: edgeTier(link.kind),
    width: edgeWidth(link.kind),
    dashed: edgeDashed(link.kind),
    // title 供 SVG <title> 与无障碍读屏使用，包含精确数值。
    title: `${sourceLabel} ↔ ${targetLabel} · ${link.kind}${suffix ? ` · ${linkCount}` : ''}`,
  }
}

/** SVG 节点的绘制半径，供组件与测试共用。 */
export const GRAPH_NODE_RADIUS = NODE_RADIUS