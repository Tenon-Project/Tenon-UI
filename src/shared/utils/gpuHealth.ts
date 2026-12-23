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

/** 拓扑图中的线段（主机桥总线支线 / 系统互连支线）。 */
export interface DiagramSegment {
  key: string
  x1: number
  y1: number
  x2: number
  y2: number
  title: string
}

/** 按主机桥 / 直连关系收敛后的一个拓扑域。 */
export interface TopologyDomain {
  id: number
  label: string
  x: number
  y: number
  width: number
  height: number
  showBox: boolean
  badge: string
  nodes: GraphNode[]
  directEdges: GraphEdge[]
  hasHostBridge: boolean
  hostBridgeKind: string
  hostBridgeX1: number
  hostBridgeX2: number
  hostBridgeY: number
  bridgeDrops: DiagramSegment[]
}

/** 两个拓扑域之间的跨 NUMA / 系统级桥接。 */
export interface TopologySystemLink {
  key: string
  kind: string
  x1: number
  y1: number
  x2: number
  y2: number
  labelX: number
  labelY: number
  title: string
}

/** 三个及以上拓扑域共享的跨 NUMA 系统互连总线。 */
export interface TopologySystemBus {
  kind: string
  x1: number
  x2: number
  y: number
  labelX: number
  labelY: number
  drops: DiagramSegment[]
  title: string
}

/** 分组/网状自适应拓扑图的完整绘制描述。 */
export interface TopologyDiagram {
  mode: 'mesh' | 'grouped'
  width: number
  height: number
  domains: TopologyDomain[]
  nodes: GraphNode[]
  directEdges: GraphEdge[]
  systemLinks: TopologySystemLink[]
  systemBus: TopologySystemBus | null
  presentTiers: EdgeTier[]
  hasDirectLinks: boolean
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

/** 分组拓扑图中的节点半径（比全网状稍大，突出节点与分组层次）。 */
export const GROUP_NODE_RADIUS = 15

const TIER_ORDER: ReadonlyArray<EdgeTier> = ['nvlink', 'pcie-high', 'pcie', 'system']

const TIER_RANK: Readonly<Record<EdgeTier, number>> = {
  nvlink: 3,
  'pcie-high': 2,
  pcie: 1,
  system: 0,
}

const GROUP_OUTER_PAD_X = 24
const GROUP_OUTER_PAD_Y = 18
const GROUP_PAD_X = 32
const GROUP_HEADER_H = 26
const GROUP_TOP_PAD = 24
const GROUP_BUS_GAP = 34
const GROUP_BOTTOM_PAD = 20
const GROUP_NODE_SPACING = 62
const GROUP_SUB_GAP = 26
const GROUP_DOMAIN_GAP = 88
const GROUP_ROW_GAP = 56
const GROUP_SYS_BUS_OFFSET = 32
const GROUP_MAX_SINGLE_ROW = 4

class UnionFind {
  private readonly parent: number[]

  constructor(items: ReadonlyArray<number>) {
    this.parent = []
    for (const item of items) {
      this.parent[item] = item
    }
  }

  find(item: number): number {
    let root = item
    while (this.parent[root] !== root) {
      root = this.parent[root]
    }
    let cursor = item
    while (this.parent[cursor] !== root) {
      const next = this.parent[cursor]
      this.parent[cursor] = root
      cursor = next
    }
    return root
  }

  union(left: number, right: number): void {
    const leftRoot = this.find(left)
    const rightRoot = this.find(right)
    if (leftRoot !== rightRoot) {
      this.parent[rightRoot] = leftRoot
    }
  }

  components(items: ReadonlyArray<number>): number[][] {
    const groups = new Map<number, number[]>()
    for (const item of items) {
      const root = this.find(item)
      const list = groups.get(root)
      if (list) list.push(item)
      else groups.set(root, [item])
    }
    return Array.from(groups.values())
      .map((group) => group.sort((a, b) => a - b))
      .sort((a, b) => a[0] - b[0])
  }
}

function summarizeKinds(kinds: Iterable<string>, fallback: string): string {
  const unique = Array.from(new Set(Array.from(kinds, (kind) => kind.trim().toUpperCase()).filter(Boolean)))
  if (unique.length === 0) return fallback
  return unique.sort().join(' / ')
}

function formatDomainLabel(members: ReadonlyArray<number>, labels: ReadonlyArray<string>): string {
  if (members.length === 0) return ''
  if (members.length === 1) return labels[members[0]] ?? `GPU${members[0]}`
  const isContiguous = members.every((value, idx) => idx === 0 || value === members[idx - 1] + 1)
  if (isContiguous) {
    const first = labels[members[0]] ?? `GPU${members[0]}`
    const last = labels[members[members.length - 1]] ?? `GPU${members[members.length - 1]}`
    return `${first}–${last}`
  }
  return members.map((index) => labels[index] ?? `GPU${index}`).join(', ')
}

function normalizeUndirectedLinks(
  links: ReadonlyArray<GpuTopologyLink> | undefined,
  count: number,
): GpuTopologyLink[] {
  const deduped = new Map<string, GpuTopologyLink>()
  for (const link of links ?? []) {
    if (link.source < 0 || link.target < 0 || link.source >= count || link.target >= count) continue
    if (link.source === link.target) continue
    const source = Math.min(link.source, link.target)
    const target = Math.max(link.source, link.target)
    const key = `${source}-${target}`
    const existing = deduped.get(key)
    if (!existing || TIER_RANK[edgeTier(link.kind)] > TIER_RANK[edgeTier(existing.kind)]) {
      deduped.set(key, { ...link, source, target })
    }
  }
  return Array.from(deduped.values())
}

function buildDomainLocal(
  id: number,
  members: number[],
  intraLinks: GpuTopologyLink[],
  labels: string[],
  levels: ReadonlyArray<GpuHealthLevel>,
): TopologyDomain {
  const directLinks = intraLinks.filter((link) => {
    const tier = edgeTier(link.kind)
    return tier === 'nvlink' || tier === 'pcie-high'
  })
  const bridgeLinks = intraLinks.filter((link) => edgeTier(link.kind) === 'pcie')

  const subUf = new UnionFind(members)
  for (const link of directLinks) {
    subUf.union(link.source, link.target)
  }
  const subComponents = subUf.components(members)
  const useHostBridgeBus = bridgeLinks.length > 0 && subComponents.length > 1
  const hostBridgeKind = summarizeKinds(bridgeLinks.map((link) => link.kind), 'PHB')

  const localNodes: GraphNode[] = []
  const subMeta: Array<{ members: number[]; centerX: number; bottomY: number }> = []
  let cursorX = GROUP_PAD_X
  const bodyTop = GROUP_HEADER_H + GROUP_TOP_PAD
  let maxContentBottom = bodyTop + GROUP_NODE_RADIUS

  // 若子组内出现 3+ 卡直连（如 NVLink 环），计算各子组高度以便整行居中对齐。
  const subRadii = subComponents.map((sub) => {
    if (sub.length < 3) return 0
    return Math.max(42, Math.min(82, sub.length * 14))
  })
  const maxSubRadius = Math.max(0, ...subRadii)
  const rowCenterY = maxSubRadius > 0 ? bodyTop - GROUP_NODE_RADIUS + maxSubRadius + GROUP_NODE_RADIUS : bodyTop

  for (let subIndex = 0; subIndex < subComponents.length; subIndex += 1) {
    const sub = subComponents[subIndex]
    const subRadius = subRadii[subIndex]
    if (subIndex > 0) {
      cursorX += GROUP_SUB_GAP
    }
    if (sub.length === 1) {
      const gpuIndex = sub[0]
      localNodes.push({
        index: gpuIndex,
        label: labels[gpuIndex] ?? `GPU${gpuIndex}`,
        x: cursorX,
        y: rowCenterY,
        level: levels[gpuIndex] ?? 'unknown',
      })
      subMeta.push({ members: sub, centerX: cursorX, bottomY: rowCenterY + GROUP_NODE_RADIUS })
      maxContentBottom = Math.max(maxContentBottom, rowCenterY + GROUP_NODE_RADIUS)
      cursorX += GROUP_NODE_SPACING
    } else if (sub.length === 2) {
      const first = sub[0]
      const second = sub[1]
      const x1 = cursorX
      const x2 = cursorX + GROUP_NODE_SPACING
      localNodes.push(
        {
          index: first,
          label: labels[first] ?? `GPU${first}`,
          x: x1,
          y: rowCenterY,
          level: levels[first] ?? 'unknown',
        },
        {
          index: second,
          label: labels[second] ?? `GPU${second}`,
          x: x2,
          y: rowCenterY,
          level: levels[second] ?? 'unknown',
        },
      )
      subMeta.push({
        members: sub,
        centerX: (x1 + x2) / 2,
        bottomY: rowCenterY + GROUP_NODE_RADIUS,
      })
      maxContentBottom = Math.max(maxContentBottom, rowCenterY + GROUP_NODE_RADIUS)
      cursorX = x2 + GROUP_NODE_SPACING
    } else {
      const centerX = cursorX + subRadius
      const centerY = rowCenterY
      let subBottom = centerY + GROUP_NODE_RADIUS
      for (let i = 0; i < sub.length; i += 1) {
        const gpuIndex = sub[i]
        const angle = (2 * Math.PI * i) / sub.length - Math.PI / 2
        const nx = Number((centerX + subRadius * Math.cos(angle)).toFixed(2))
        const ny = Number((centerY + subRadius * Math.sin(angle)).toFixed(2))
        localNodes.push({
          index: gpuIndex,
          label: labels[gpuIndex] ?? `GPU${gpuIndex}`,
          x: nx,
          y: ny,
          level: levels[gpuIndex] ?? 'unknown',
        })
        subBottom = Math.max(subBottom, ny + GROUP_NODE_RADIUS)
      }
      subMeta.push({ members: sub, centerX, bottomY: subBottom })
      maxContentBottom = Math.max(maxContentBottom, subBottom)
      cursorX = centerX + subRadius + GROUP_NODE_SPACING
    }
  }

  const lastRightX = cursorX - GROUP_NODE_SPACING
  const minWidth = members.length === 1 ? 108 : 132
  const rawWidth = Math.max(minWidth, lastRightX + GROUP_PAD_X)
  // 若按最小宽度扩宽，把内部元素水平居中。
  const contentWidth = lastRightX - GROUP_PAD_X
  const centerShift = rawWidth > contentWidth + GROUP_PAD_X * 2
    ? (rawWidth - (contentWidth + GROUP_PAD_X * 2)) / 2
    : 0
  if (centerShift > 0) {
    for (const node of localNodes) {
      node.x = Number((node.x + centerShift).toFixed(2))
    }
    for (const meta of subMeta) {
      meta.centerX = Number((meta.centerX + centerShift).toFixed(2))
    }
  }

  const hostBridgeY = useHostBridgeBus ? maxContentBottom + GROUP_BUS_GAP - GROUP_NODE_RADIUS : 0
  const hostBridgeX1 = useHostBridgeBus ? subMeta[0].centerX : 0
  const hostBridgeX2 = useHostBridgeBus ? subMeta[subMeta.length - 1].centerX : 0
  const bridgeDrops: DiagramSegment[] = useHostBridgeBus
    ? subMeta.map((meta) => ({
        key: `d${id}-drop-${meta.members.join('_')}`,
        x1: meta.centerX,
        y1: meta.bottomY,
        x2: meta.centerX,
        y2: hostBridgeY,
        title: `${formatDomainLabel(meta.members, labels)} · ${hostBridgeKind}`,
      }))
    : []

  const height = useHostBridgeBus
    ? hostBridgeY + GROUP_BOTTOM_PAD + 8
    : maxContentBottom + GROUP_BOTTOM_PAD

  // 正常情况下 PHB 均通过总线表达；若极端场景存在同一直接子组内的 PHB 边，保留为可见连线。
  const edgesToDraw = useHostBridgeBus ? directLinks : [...directLinks, ...bridgeLinks]
  const directEdges = edgesToDraw.map((link) => toEdge(link, labels, maxSubRadius))

  let badge = ''
  if (useHostBridgeBus) {
    badge = hostBridgeKind
  } else if (directLinks.length > 0) {
    const directTiers = new Set(directLinks.map((link) => edgeTier(link.kind)))
    if (directTiers.size === 1 && directTiers.has('nvlink')) {
      badge = summarizeKinds(directLinks.map((link) => link.kind), 'NVLink')
    } else if (directTiers.size === 1 && directTiers.has('pcie-high')) {
      badge = summarizeKinds(directLinks.map((link) => link.kind), 'PIX')
    }
  } else if (bridgeLinks.length > 0) {
    badge = hostBridgeKind
  }

  return {
    id,
    label: formatDomainLabel(members, labels),
    x: 0,
    y: 0,
    width: Number(rawWidth.toFixed(2)),
    height: Number(height.toFixed(2)),
    showBox: true,
    badge,
    nodes: localNodes.sort((a, b) => a.index - b.index),
    directEdges,
    hasHostBridge: useHostBridgeBus,
    hostBridgeKind,
    hostBridgeX1,
    hostBridgeX2,
    hostBridgeY,
    bridgeDrops,
  }
}

function shiftDomain(domain: TopologyDomain, dx: number, dy: number): void {
  domain.x = Number((domain.x + dx).toFixed(2))
  domain.y = Number((domain.y + dy).toFixed(2))
  for (const node of domain.nodes) {
    node.x = Number((node.x + dx).toFixed(2))
    node.y = Number((node.y + dy).toFixed(2))
  }
  if (domain.hasHostBridge) {
    domain.hostBridgeX1 = Number((domain.hostBridgeX1 + dx).toFixed(2))
    domain.hostBridgeX2 = Number((domain.hostBridgeX2 + dx).toFixed(2))
    domain.hostBridgeY = Number((domain.hostBridgeY + dy).toFixed(2))
  }
  for (const drop of domain.bridgeDrops) {
    drop.x1 = Number((drop.x1 + dx).toFixed(2))
    drop.y1 = Number((drop.y1 + dy).toFixed(2))
    drop.x2 = Number((drop.x2 + dx).toFixed(2))
    drop.y2 = Number((drop.y2 + dy).toFixed(2))
  }
}

/**
 * 构建自适应 GPU 拓扑图：
 * - 单域且全部为 NVLink / PCIe 交换机直连（或无连线）时，使用经典的环形网状图。
 * - 存在 PCIe 主机桥（PHB/SOC）或跨 NUMA（SYS/NODE）分域时，改为按域分组布局：
 *   同一主机桥下的 GPU 通过共享总线汇聚，跨 NUMA 用单条系统互连桥（3+ 域用共享总线）
 *   代替两两交叉虚线，避免把 PHB+SYS 误看成全互联直连。
 */
export function buildTopologyDiagram(
  topology: GpuTopology | null | undefined,
  levels: ReadonlyArray<GpuHealthLevel> = [],
): TopologyDiagram {
  const labels = topology?.labels ?? []
  const count = labels.length
  if (count === 0) {
    return {
      mode: 'mesh',
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      domains: [],
      nodes: [],
      directEdges: [],
      systemLinks: [],
      systemBus: null,
      presentTiers: [],
      hasDirectLinks: false,
    }
  }

  const validLinks = normalizeUndirectedLinks(topology?.links, count)
  const tierSet = new Set(validLinks.map((link) => edgeTier(link.kind)))
  const presentTiers = TIER_ORDER.filter((tier) => tierSet.has(tier))
  const hasDirectLinks = tierSet.has('nvlink') || tierSet.has('pcie-high')
  const hasBridgeOrSystem = tierSet.has('pcie') || tierSet.has('system')

  // 纯直连全互联或无连线数据：沿用环形网状布局。
  if (validLinks.length === 0 || !hasBridgeOrSystem) {
    const mesh = buildGraphLayout(topology, levels)
    return {
      mode: 'mesh',
      width: mesh.width,
      height: mesh.height,
      domains: [],
      nodes: mesh.nodes,
      directEdges: mesh.edges,
      systemLinks: [],
      systemBus: null,
      presentTiers,
      hasDirectLinks,
    }
  }

  const domainUf = new UnionFind(Array.from({ length: count }, (_, index) => index))
  for (const link of validLinks) {
    if (edgeTier(link.kind) !== 'system') {
      domainUf.union(link.source, link.target)
    }
  }
  const components = domainUf.components(Array.from({ length: count }, (_, index) => index))
  const memberToDomain = new Map<number, number>()
  components.forEach((group, domainId) => {
    for (const member of group) {
      memberToDomain.set(member, domainId)
    }
  })

  const intraLinksByDomain: GpuTopologyLink[][] = components.map(() => [])
  const systemLinksRaw: GpuTopologyLink[] = []
  for (const link of validLinks) {
    const leftDomain = memberToDomain.get(link.source)
    const rightDomain = memberToDomain.get(link.target)
    if (leftDomain !== undefined && leftDomain === rightDomain) {
      intraLinksByDomain[leftDomain].push(link)
    } else {
      systemLinksRaw.push(link)
    }
  }

  const domains = components.map((members, id) =>
    buildDomainLocal(id, members, intraLinksByDomain[id], labels, levels),
  )

  const systemLinks: TopologySystemLink[] = []
  let systemBus: TopologySystemBus | null = null
  let totalWidth = 0
  let totalHeight = 0

  if (domains.length === 1) {
    const only = domains[0]
    shiftDomain(only, GROUP_OUTER_PAD_X, GROUP_OUTER_PAD_Y)
    totalWidth = only.width + GROUP_OUTER_PAD_X * 2
    totalHeight = only.height + GROUP_OUTER_PAD_Y * 2
  } else if (domains.length === 2) {
    const [left, right] = domains
    const maxHeight = Math.max(left.height, right.height)
    left.height = maxHeight
    right.height = maxHeight
    shiftDomain(left, GROUP_OUTER_PAD_X, GROUP_OUTER_PAD_Y)
    shiftDomain(right, GROUP_OUTER_PAD_X + left.width + GROUP_DOMAIN_GAP, GROUP_OUTER_PAD_Y)

    const kind = summarizeKinds(systemLinksRaw.map((link) => link.kind), 'SYS')
    const alignedBridgeY = left.hasHostBridge && right.hasHostBridge && Math.abs(left.hostBridgeY - right.hostBridgeY) < 1
    const anchorY = alignedBridgeY
      ? left.hostBridgeY
      : Number((left.y + maxHeight / 2).toFixed(2))
    const x1 = Number((left.x + left.width).toFixed(2))
    const x2 = right.x
    systemLinks.push({
      key: `sys-${left.id}-${right.id}`,
      kind,
      x1,
      y1: anchorY,
      x2,
      y2: anchorY,
      labelX: Number(((x1 + x2) / 2).toFixed(2)),
      labelY: anchorY,
      title: `${left.label} ↔ ${right.label} · ${kind}`,
    })
    totalWidth = right.x + right.width + GROUP_OUTER_PAD_X
    totalHeight = GROUP_OUTER_PAD_Y + maxHeight + GROUP_OUTER_PAD_Y
  } else {
    const gapX = 28
    const rowCount = domains.length > GROUP_MAX_SINGLE_ROW ? 2 : 1
    const firstRowCount = rowCount === 1 ? domains.length : Math.ceil(domains.length / 2)
    const rows = rowCount === 1
      ? [domains]
      : [domains.slice(0, firstRowCount), domains.slice(firstRowCount)]

    const rowWidths = rows.map(
      (row) => row.reduce((sum, domain) => sum + domain.width, 0) + Math.max(0, row.length - 1) * gapX,
    )
    const maxRowWidth = Math.max(...rowWidths)
    const rowHeights = rows.map((row) => Math.max(...row.map((domain) => domain.height)))
    const systemKind = summarizeKinds(systemLinksRaw.map((link) => link.kind), 'SYS')

    let busY = 0
    let busDrops: DiagramSegment[] = []
    if (rowCount === 1) {
      const row = rows[0]
      const rowHeight = rowHeights[0]
      let cursorX = GROUP_OUTER_PAD_X
      for (const domain of row) {
        domain.height = rowHeight
        shiftDomain(domain, cursorX, GROUP_OUTER_PAD_Y)
        cursorX += domain.width + gapX
      }
      busY = GROUP_OUTER_PAD_Y + rowHeight + GROUP_SYS_BUS_OFFSET
      busDrops = row.map((domain) => {
        const cx = Number((domain.x + domain.width / 2).toFixed(2))
        return {
          key: `sys-drop-${domain.id}`,
          x1: cx,
          y1: Number((domain.y + domain.height).toFixed(2)),
          x2: cx,
          y2: busY,
          title: `${domain.label} · ${systemKind}`,
        }
      })
      totalWidth = GROUP_OUTER_PAD_X * 2 + maxRowWidth
      totalHeight = busY + 26
    } else {
      const topRow = rows[0]
      const bottomRow = rows[1]
      const topHeight = rowHeights[0]
      const bottomHeight = rowHeights[1]
      const topOffset = GROUP_OUTER_PAD_X + (maxRowWidth - rowWidths[0]) / 2
      const bottomOffset = GROUP_OUTER_PAD_X + (maxRowWidth - rowWidths[1]) / 2
      const bottomY = GROUP_OUTER_PAD_Y + topHeight + GROUP_ROW_GAP
      busY = GROUP_OUTER_PAD_Y + topHeight + GROUP_ROW_GAP / 2

      let topCursor = topOffset
      for (const domain of topRow) {
        domain.height = topHeight
        shiftDomain(domain, topCursor, GROUP_OUTER_PAD_Y)
        topCursor += domain.width + gapX
      }
      let bottomCursor = bottomOffset
      for (const domain of bottomRow) {
        domain.height = bottomHeight
        shiftDomain(domain, bottomCursor, bottomY)
        bottomCursor += domain.width + gapX
      }
      busDrops = [
        ...topRow.map((domain) => {
          const cx = Number((domain.x + domain.width / 2).toFixed(2))
          return {
            key: `sys-drop-${domain.id}`,
            x1: cx,
            y1: Number((domain.y + domain.height).toFixed(2)),
            x2: cx,
            y2: busY,
            title: `${domain.label} · ${systemKind}`,
          }
        }),
        ...bottomRow.map((domain) => {
          const cx = Number((domain.x + domain.width / 2).toFixed(2))
          return {
            key: `sys-drop-${domain.id}`,
            x1: cx,
            y1: domain.y,
            x2: cx,
            y2: busY,
            title: `${domain.label} · ${systemKind}`,
          }
        }),
      ]
      totalWidth = GROUP_OUTER_PAD_X * 2 + maxRowWidth
      totalHeight = bottomY + bottomHeight + GROUP_OUTER_PAD_Y
    }

    const xs = busDrops.map((drop) => drop.x1)
    const busX1 = Math.min(...xs)
    const busX2 = Math.max(...xs)
    systemBus = {
      kind: systemKind,
      x1: busX1,
      x2: busX2,
      y: busY,
      labelX: Number(((busX1 + busX2) / 2).toFixed(2)),
      labelY: busY,
      drops: busDrops,
      title: `${domains.map((domain) => domain.label).join(' ↔ ')} · ${systemKind}`,
    }
  }

  return {
    mode: 'grouped',
    width: Number(totalWidth.toFixed(2)),
    height: Number(totalHeight.toFixed(2)),
    domains,
    nodes: domains.flatMap((domain) => domain.nodes).sort((a, b) => a.index - b.index),
    directEdges: domains.flatMap((domain) => domain.directEdges),
    systemLinks,
    systemBus,
    presentTiers,
    hasDirectLinks,
  }
}