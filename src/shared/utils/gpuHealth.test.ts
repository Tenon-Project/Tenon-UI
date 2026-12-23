import { describe, expect, it } from 'vitest'

import type { GpuTopology } from '@/shared/api/node_manager'
import {
  buildGraphLayout,
  buildTopologyDiagram,
  eccDeltaLabel,
  edgeDashed,
  edgeLinkCount,
  edgeTier,
  edgeWidth,
  formatEcc,
  healthLevelTone,
  reasonI18nKey,
} from '@/shared/utils/gpuHealth'

const topology = (labels: string[], links: GpuTopology['links'] = []): GpuTopology => ({
  labels,
  matrix: labels.map((_, row) => labels.map((__, col) => (row === col ? 'X' : 'SYS'))),
  links,
  nic_links: [],
})

describe('gpu health presentation utils', () => {
  it('maps every health level to a distinct semantic tone', () => {
    expect(healthLevelTone('ok')).toBe('success')
    expect(healthLevelTone('warning')).toBe('warning')
    expect(healthLevelTone('critical')).toBe('error')
    // unknown 表示"无法判断"，必须与 ok 的"确认健康"区分开。
    expect(healthLevelTone('unknown')).toBe('grey')
    expect(healthLevelTone(undefined)).toBe('grey')
  })

  it('maps known reason codes to i18n keys and falls back for unknown ones', () => {
    expect(reasonI18nKey('ecc_uncorrected')).toBe('node.control.gpu.reasons.ecc_uncorrected')
    expect(reasonI18nKey('nvlink_link_down')).toBe('node.control.gpu.reasons.nvlink_link_down')
    expect(reasonI18nKey('totally_unknown')).toBe('node.control.gpu.reasons.unknown')
  })

  it('sums volatile and aggregate ECC counters', () => {
    const ecc = formatEcc({
      corrected_volatile: 1,
      corrected_aggregate: 2,
      uncorrected_volatile: 3,
      uncorrected_aggregate: 4,
    })
    expect(ecc).toEqual({ corrected: 3, uncorrected: 7, available: true })
  })

  it('reports unavailable ECC instead of zero when counters are missing', () => {
    // 缺少计数器与"零个错误"语义相反，必须能区分。
    expect(formatEcc(undefined)).toEqual({ corrected: 0, uncorrected: 0, available: false })
  })

  it('degrades gracefully on malformed ECC values', () => {
    const ecc = formatEcc({ corrected_volatile: 'x' as unknown as number, corrected_aggregate: 5 })
    expect(ecc.corrected).toBe(5)
    expect(ecc.available).toBe(true)
  })

  it('renders ECC delta only when a baseline exists', () => {
    expect(eccDeltaLabel(undefined)).toBe('')
    expect(eccDeltaLabel({ corrected: 2, uncorrected: 0, comparable: false })).toBe('')
    expect(eccDeltaLabel({ corrected: 2, uncorrected: 1, comparable: true })).toBe('+2 / +1')
    // 没有增长时不显示 "+0"，避免制造噪声。
    expect(eccDeltaLabel({ corrected: 0, uncorrected: 0, comparable: true })).toBe('')
  })

  it('classifies interconnect kinds into bandwidth tiers', () => {
    expect(edgeTier('NV12')).toBe('nvlink')
    expect(edgeTier('nv1')).toBe('nvlink')
    expect(edgeTier('PIX')).toBe('pcie-high')
    expect(edgeTier('PXB')).toBe('pcie-high')
    expect(edgeTier('PHB')).toBe('pcie')
    expect(edgeTier('SOC')).toBe('pcie')
    expect(edgeTier('SYS')).toBe('system')
    expect(edgeTier(undefined)).toBe('system')
  })

  it('parses bonded NVLink counts only for NV kinds', () => {
    expect(edgeLinkCount('NV18')).toBe(18)
    expect(edgeLinkCount('NV1')).toBe(1)
    expect(edgeLinkCount('PIX')).toBe(0)
    expect(edgeLinkCount(undefined)).toBe(0)
  })

  it('makes NVLink visibly wider than PCIe and system links', () => {
    const nv18 = edgeWidth('NV18')
    const nv1 = edgeWidth('NV1')
    const pix = edgeWidth('PIX')
    const sys = edgeWidth('SYS')
    expect(nv18).toBeGreaterThan(nv1)
    expect(nv1).toBeGreaterThan(pix)
    expect(pix).toBeGreaterThan(sys)
  })

  it('dashes only cross-NUMA system links', () => {
    expect(edgeDashed('SYS')).toBe(true)
    expect(edgeDashed('NV12')).toBe(false)
    expect(edgeDashed('PIX')).toBe(false)
  })

  it('returns an empty layout without a topology', () => {
    const layout = buildGraphLayout(null)
    expect(layout.nodes).toEqual([])
    expect(layout.edges).toEqual([])
  })

  it('centres a single GPU', () => {
    const layout = buildGraphLayout(topology(['GPU0']), ['ok'])
    expect(layout.nodes).toHaveLength(1)
    expect(layout.nodes[0].x).toBe(layout.centerX)
    expect(layout.nodes[0].y).toBe(layout.centerY)
    expect(layout.nodes[0].level).toBe('ok')
  })

  it('places two GPUs side by side', () => {
    const layout = buildGraphLayout(topology(['GPU0', 'GPU1']))
    expect(layout.nodes[0].y).toBe(layout.nodes[1].y)
    expect(layout.nodes[0].x).toBeLessThan(layout.nodes[1].x)
  })

  it('spreads multiple GPUs evenly on a circle', () => {
    const layout = buildGraphLayout(topology(['GPU0', 'GPU1', 'GPU2', 'GPU3']))
    const distances = layout.nodes.map((node) => Math.hypot(node.x - layout.centerX, node.y - layout.centerY))
    for (const distance of distances) {
      expect(distance).toBeCloseTo(layout.radius, 1)
    }
    // GPU0 固定从正上方开始，便于跨节点对照。
    expect(layout.nodes[0].y).toBeLessThan(layout.centerY)
  })

  it('builds one edge per topology link with readable titles', () => {
    const layout = buildGraphLayout(
      topology(['GPU0', 'GPU1', 'GPU2'], [{ source: 0, target: 1, kind: 'NV12', link_count: 12 }]),
    )
    expect(layout.edges).toHaveLength(1)
    const edge = layout.edges[0]
    expect(edge.tier).toBe('nvlink')
    expect(edge.linkCount).toBe(12)
    expect(edge.title).toBe('GPU0 ↔ GPU1 · NV12 · 12')
  })

  it('drops self loops and out-of-range links', () => {
    const layout = buildGraphLayout(topology(['GPU0', 'GPU1'], [
      { source: 0, target: 0, kind: 'NV12' },
      { source: 0, target: 9, kind: 'NV12' },
      { source: 0, target: 1, kind: 'NV12' },
    ]))
    expect(layout.edges).toHaveLength(1)
  })

  it('keeps eight-GPU full mesh readable by rendering 28 edges', () => {
    const labels = Array.from({ length: 8 }, (_, index) => `GPU${index}`)
    const links: GpuTopology['links'] = []
    for (let source = 0; source < labels.length; source += 1) {
      for (let target = source + 1; target < labels.length; target += 1) {
        links.push({ source, target, kind: 'NV18', link_count: 18 })
      }
    }
    const layout = buildGraphLayout(topology(labels, links))
    expect(layout.nodes).toHaveLength(8)
    expect(layout.edges).toHaveLength(28)
    expect(layout.edges.every((edge) => edge.tier === 'nvlink')).toBe(true)
  })

  it('groups dual-NUMA PHB+SYS topology into domain buses instead of a full mesh', () => {
    const labels = ['GPU0', 'GPU1', 'GPU2', 'GPU3', 'GPU4']
    const links: GpuTopology['links'] = [
      { source: 0, target: 1, kind: 'PHB' },
      { source: 0, target: 2, kind: 'PHB' },
      { source: 1, target: 2, kind: 'PHB' },
      { source: 3, target: 4, kind: 'PHB' },
      { source: 0, target: 3, kind: 'SYS' },
      { source: 0, target: 4, kind: 'SYS' },
      { source: 1, target: 3, kind: 'SYS' },
      { source: 1, target: 4, kind: 'SYS' },
      { source: 2, target: 3, kind: 'SYS' },
      { source: 2, target: 4, kind: 'SYS' },
    ]
    const diagram = buildTopologyDiagram(topology(labels, links), ['ok', 'ok', 'ok', 'ok', 'ok'])

    expect(diagram.mode).toBe('grouped')
    expect(diagram.hasDirectLinks).toBe(false)
    expect(diagram.presentTiers).toEqual(['pcie', 'system'])
    expect(diagram.domains).toHaveLength(2)
    expect(diagram.domains[0].label).toBe('GPU0–GPU2')
    expect(diagram.domains[0].hasHostBridge).toBe(true)
    expect(diagram.domains[0].hostBridgeKind).toBe('PHB')
    expect(diagram.domains[0].directEdges).toHaveLength(0)
    expect(diagram.domains[0].bridgeDrops).toHaveLength(3)
    expect(diagram.domains[1].label).toBe('GPU3–GPU4')
    expect(diagram.domains[1].hasHostBridge).toBe(true)
    expect(diagram.domains[1].directEdges).toHaveLength(0)
    expect(diagram.domains[1].bridgeDrops).toHaveLength(2)
    expect(diagram.systemLinks).toHaveLength(1)
    expect(diagram.systemLinks[0].kind).toBe('SYS')
    expect(diagram.systemLinks[0].y1).toBe(diagram.systemLinks[0].y2)
    expect(diagram.systemBus).toBeNull()
  })

  it('keeps pure NVLink mesh in circular mesh mode', () => {
    const labels = Array.from({ length: 8 }, (_, index) => `GPU${index}`)
    const links: GpuTopology['links'] = []
    for (let source = 0; source < labels.length; source += 1) {
      for (let target = source + 1; target < labels.length; target += 1) {
        links.push({ source, target, kind: 'NV18', link_count: 18 })
      }
    }
    const diagram = buildTopologyDiagram(topology(labels, links))
    expect(diagram.mode).toBe('mesh')
    expect(diagram.hasDirectLinks).toBe(true)
    expect(diagram.presentTiers).toEqual(['nvlink'])
    expect(diagram.directEdges).toHaveLength(28)
  })

  it('preserves direct PIX/NVLink edges inside PHB host-bridge domains', () => {
    const labels = ['GPU0', 'GPU1', 'GPU2', 'GPU3']
    const links: GpuTopology['links'] = [
      { source: 0, target: 1, kind: 'PIX' },
      { source: 2, target: 3, kind: 'PIX' },
      { source: 0, target: 2, kind: 'PHB' },
      { source: 0, target: 3, kind: 'PHB' },
      { source: 1, target: 2, kind: 'PHB' },
      { source: 1, target: 3, kind: 'PHB' },
    ]
    const diagram = buildTopologyDiagram(topology(labels, links))

    expect(diagram.mode).toBe('grouped')
    expect(diagram.hasDirectLinks).toBe(true)
    expect(diagram.domains).toHaveLength(1)
    expect(diagram.domains[0].hasHostBridge).toBe(true)
    expect(diagram.domains[0].directEdges).toHaveLength(2)
    expect(diagram.domains[0].bridgeDrops).toHaveLength(2)
    expect(diagram.presentTiers).toEqual(['pcie-high', 'pcie'])
  })

  it('connects three or more SYS-separated domains via a shared system bus', () => {
    const labels = ['GPU0', 'GPU1', 'GPU2']
    const links: GpuTopology['links'] = [
      { source: 0, target: 1, kind: 'SYS' },
      { source: 0, target: 2, kind: 'SYS' },
      { source: 1, target: 2, kind: 'SYS' },
    ]
    const diagram = buildTopologyDiagram(topology(labels, links))

    expect(diagram.mode).toBe('grouped')
    expect(diagram.domains).toHaveLength(3)
    expect(diagram.systemLinks).toHaveLength(0)
    expect(diagram.systemBus).not.toBeNull()
    expect(diagram.systemBus?.kind).toBe('SYS')
    expect(diagram.systemBus?.drops).toHaveLength(3)
  })
})