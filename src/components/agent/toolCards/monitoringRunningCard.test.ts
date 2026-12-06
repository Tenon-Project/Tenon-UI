import { describe, expect, it } from 'vitest'
import { buildMonitoringRunningCardModel } from './monitoringRunningCard.ts'

describe('MonitoringRunningToolCard model', () => {
  it('normalizes running monitoring request details for the v2 agent card design', () => {
    const model = buildMonitoringRunningCardModel({
      title: '获取监控数据',
      name: 'get_monitoring_data',
      icon: 'mdi-pulse',
      status: 'running',
      statusLabel: '执行中',
      tone: 'read',
      duration: '0.8s',
      args: {
        node_uuid: 'prod-node-12',
        metric: 'cpu',
        time_range: '1h',
        aggregation: 'avg',
      },
    })

    expect(model.shell.title).toBe('获取监控数据')
    expect(model.shell.name).toBe('get_monitoring_data')
    expect(model.shell.statusLabel).toBe('执行中')
    expect(model.shell.duration).toBe('0.8s')
    expect(model.rows).toEqual([
      { icon: 'mdi-server-network', label: '节点', value: 'prod-node-12' },
      { icon: 'mdi-chart-bar', label: '指标', value: 'CPU' },
      { icon: 'mdi-clock-outline', label: '范围', value: '最近 1 小时' },
      { icon: 'mdi-chart-pie', label: '聚合', value: '平均值' },
    ])
    expect(model.progressLabel).toBe('正在读取实时指标...')
  })

  it('keeps long node identifiers available without truncating the model value', () => {
    const longNode = 'prod-cluster-a-edge-node-with-extra-long-identifier-0007'
    const model = buildMonitoringRunningCardModel({
      status: 'running',
      args: {
        node: longNode,
        metric: 'memory',
        range: '24h',
        aggregation: 'max',
      },
    })

    expect(model.rows[0].value).toBe(longNode)
    expect(model.rows[1].value).toBe('MEMORY')
    expect(model.rows[2].value).toBe('最近 24 小时')
    expect(model.rows[3].value).toBe('最大值')
  })

  it('normalizes completed monitoring data for the result card design', () => {
    const model = buildMonitoringRunningCardModel({
      title: '监控数据',
      name: 'get_monitoring_data',
      status: 'completed',
      statusLabel: '已完成',
      duration: '0.8s',
      args: {
        node_name: 'prod-node-12',
        metric: 'cpu',
        time_range: '1h',
        aggregation: 'avg',
      },
      resultRecord: {
        current: 42,
        average: 39,
        peak: 78,
        source_label: 'Redis 实时缓存',
        data: [
          { timestamp: '2026-06-20T18:00:00+08:00', value: 15 },
          { timestamp: '2026-06-20T18:10:00+08:00', value: 27 },
          { timestamp: '2026-06-20T18:20:00+08:00', value: 35 },
          { timestamp: '2026-06-20T18:30:00+08:00', value: 29 },
          { timestamp: '2026-06-20T18:40:00+08:00', value: 49 },
          { timestamp: '2026-06-20T18:50:00+08:00', value: 78 },
          { timestamp: '2026-06-20T19:00:00+08:00', value: 28 },
          { timestamp: '2026-06-20T19:10:00+08:00', value: 42 },
        ],
      },
    })

    expect(model.running).toBe(false)
    expect(model.shell.title).toBe('监控数据')
    expect(model.shell.statusLabel).toBe('已完成')
    expect(model.nodeLabel).toBe('prod-node-12')
    expect(model.metricLabel).toBe('CPU')
    expect(model.rangeLabel).toBe('最近 1 小时')
    expect(model.aggregationLabel).toBe('平均值')
    expect(model.stats).toEqual([
      { key: 'current', label: '当前', value: '42%' },
      { key: 'average', label: '平均', value: '39%' },
      { key: 'peak', label: '峰值', value: '78%' },
    ])
    expect(model.xLabels).toEqual(['18:00', '18:10', '18:20', '18:30', '18:40', '18:50', '19:00', '19:10'])
    expect(model.sourceLabel).toBe('Redis 实时缓存')
  })

  it('uses status-specific progress labels for browser state previews', () => {
    const completed = buildMonitoringRunningCardModel({
      status: 'completed',
      statusLabel: '已完成',
      args: {},
    })
    const failed = buildMonitoringRunningCardModel({
      status: 'failed',
      statusLabel: '执行失败',
      error: 'TDengine 查询超时',
      args: {},
    })

    expect(completed.progressLabel).toBe('监控数据读取完成')
    expect(failed.progressLabel).toBe('TDengine 查询超时')
  })
})
