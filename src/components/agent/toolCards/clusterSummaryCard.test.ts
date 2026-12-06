import { describe, expect, it } from 'vitest'
import { buildClusterSummaryCardModel } from './clusterSummaryCard.ts'

describe('ClusterSummaryToolCard model', () => {
  it('normalizes running cluster summary request details for the v2 agent card design', () => {
    const model = buildClusterSummaryCardModel({
      title: '获取集群摘要',
      name: 'get_cluster_summary',
      icon: 'mdi-sitemap-outline',
      status: 'running',
      statusLabel: '调用中',
      tone: 'read',
      duration: '0.4s',
      args: {
        group_name: '生产集群',
        summary_scope: '在线与离线节点',
        permission: 'group.read',
      },
      metadata: {
        progress: 56,
      },
    })

    expect(model.running).toBe(true)
    expect(model.shell.title).toBe('获取集群摘要')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.duration).toBe('0.4s')
    expect(model.requestRows).toEqual([
      { icon: 'mdi-account-group-outline', label: '节点组', value: '生产集群' },
      { icon: 'mdi-clock-outline', label: '统计范围', value: '在线与离线节点' },
      { icon: 'mdi-shield-check-outline', label: '权限', value: 'group.read' },
    ])
    expect(model.progress).toBe(56)
    expect(model.runningText).toBe('正在汇总集群状态...')
  })

  it('normalizes cluster summary result metrics for the v2 agent card design', () => {
    const model = buildClusterSummaryCardModel({
      title: '集群摘要',
      name: 'get_cluster_summary',
      icon: 'mdi-sitemap-outline',
      status: 'completed',
      statusLabel: '已完成',
      tone: 'read',
      duration: '1.2s',
      resultRecord: {
        total_nodes: 24,
        online_nodes: 22,
        offline_nodes: 2,
        online_rate: 91.67,
        group_name: '生产集群',
      },
    })

    expect(model.shell.title).toBe('集群摘要')
    expect(model.shell.name).toBe('get_cluster_summary')
    expect(model.shell.statusLabel).toBe('已完成')
    expect(model.shell.duration).toBe('1.2s')
    expect(model.metrics).toEqual([
      { key: 'total', label: '节点总数', value: '24', tone: 'success' },
      { key: 'online', label: '在线节点', value: '22', tone: 'success' },
      { key: 'offline', label: '离线节点', value: '2', tone: 'muted' },
      { key: 'onlineRate', label: '在线率', value: '91.7%', tone: 'success', rate: 91.7 },
    ])
    expect(model.summary).toBe('生产集群状态正常，2 个节点离线。')
    expect(model.summaryIcon).toBe('mdi-check-circle-outline')
    expect(model.summaryTone).toBe('success')
  })

  it('keeps explicit long summaries available for expanded browser checks', () => {
    const summary = '生产集群跨 LoongArch64 与 X86 节点运行，当前在线率稳定，需继续观察边缘节点重连状态。'
    const model = buildClusterSummaryCardModel({
      status: 'completed',
      summary,
      resultRecord: {
        total: 7,
        online: 7,
        online_rate: 1,
      },
    })

    expect(model.metrics[0].value).toBe('7')
    expect(model.metrics[3].value).toBe('100%')
    expect(model.summary).toBe(summary)
  })

  it('uses failed summary tone when cluster summary cannot be loaded', () => {
    const model = buildClusterSummaryCardModel({
      status: 'failed',
      statusLabel: '执行失败',
      resultRecord: {
        message: '节点数据暂不可用',
      },
    })

    expect(model.summary).toBe('节点数据暂不可用')
    expect(model.summaryIcon).toBe('mdi-close-circle-outline')
    expect(model.summaryTone).toBe('failed')
  })
})
