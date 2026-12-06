import { describe, expect, it } from 'vitest'
import { buildPerformanceCardModel } from './performanceCard.ts'

describe('PerformanceToolCard model', () => {
  it('normalizes a running performance request for the v2 agent card design', () => {
    const model = buildPerformanceCardModel({
      title: '获取节点性能指标',
      name: 'get_node_performance',
      icon: 'mdi-chart-line',
      status: 'running',
      statusLabel: '调用中',
      tone: 'read',
      duration: '0.7s',
      args: {
        node_name: 'prod-node-12',
        metric: 'cpu',
        time_range: '1h',
      },
      metadata: {
        progress: 56,
      },
    })

    expect(model.running).toBe(true)
    expect(model.shell.title).toBe('获取节点性能指标')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.duration).toBe('0.7s')
    expect(model.requestRows).toEqual([
      { key: 'node', icon: 'mdi-server-network', label: '节点', value: 'prod-node-12' },
      { key: 'metric', icon: 'mdi-chart-bar', label: '指标', value: 'CPU' },
      { key: 'range', icon: 'mdi-clock-outline', label: '范围', value: '最近 1 小时' },
    ])
    expect(model.progress).toBe(56)
    expect(model.runningText).toBe('正在查询历史性能指标...')
  })

  it('normalizes CPU performance trend data for the v2 agent card design', () => {
    const model = buildPerformanceCardModel({
      title: '性能趋势',
      name: 'get_node_performance',
      icon: 'mdi-chart-line',
      status: 'completed',
      statusLabel: '已完成',
      tone: 'read',
      duration: '1.4s',
      args: {
        metric: 'cpu',
        time_range: '1h',
      },
      resultRecord: {
        metric: 'cpu',
        time_range: '1h',
        current: 42,
        average: 39,
        peak: 78,
        data: [
          { timestamp: '2026-06-20T18:00:00+08:00', value: 20 },
          { timestamp: '2026-06-20T18:10:00+08:00', value: 31 },
          { timestamp: '2026-06-20T18:20:00+08:00', value: 40 },
          { timestamp: '2026-06-20T18:30:00+08:00', value: 36 },
          { timestamp: '2026-06-20T18:40:00+08:00', value: 58 },
          { timestamp: '2026-06-20T18:45:00+08:00', value: 78 },
          { timestamp: '2026-06-20T18:50:00+08:00', value: 62 },
          { timestamp: '2026-06-20T19:00:00+08:00', value: 39 },
        ],
      },
    })

    expect(model.shell.title).toBe('CPU 性能趋势')
    expect(model.shell.name).toBe('get_node_performance')
    expect(model.shell.statusLabel).toBe('已完成')
    expect(model.shell.duration).toBe('1.4s')
    expect(model.metricLabel).toBe('CPU')
    expect(model.timeRangeLabel).toBe('最近 1 小时')
    expect(model.stats).toEqual([
      { key: 'current', label: '当前', value: '42%' },
      { key: 'average', label: '平均', value: '39%' },
      { key: 'peak', label: '峰值', value: '78%' },
    ])
    expect(model.xLabels).toEqual(['18:00', '18:10', '18:20', '18:30', '18:40', '18:45', '18:50', '19:00'])
    expect(model.points).toHaveLength(8)
    expect(model.points.at(-1)?.value).toBe(39)
    // 绘图坐标由图表层根据容器尺寸计算，模型只提供数值与时间标签。
    expect(Object.keys(model.points[0]).sort()).toEqual(['label', 'value'])
    expect(model.sourceLabel).toBe('TDengine 历史指标')
  })

  it('keeps long ranges and fractional values available for browser checks', () => {
    const model = buildPerformanceCardModel({
      status: 'completed',
      args: {
        metric: 'memory',
        time_range: '24h',
      },
      resultRecord: {
        data: [0.12, 0.64, 0.924],
      },
    })

    expect(model.shell.title).toBe('内存 性能趋势')
    expect(model.metricLabel).toBe('内存')
    expect(model.timeRangeLabel).toBe('最近 24 小时')
    expect(model.stats).toEqual([
      { key: 'current', label: '当前', value: '92%' },
      { key: 'average', label: '平均', value: '56%' },
      { key: 'peak', label: '峰值', value: '92%' },
    ])
  })

  it('uses failed summary when performance history cannot be loaded', () => {
    const model = buildPerformanceCardModel({
      status: 'failed',
      statusLabel: '执行失败',
      tone: 'failed',
      error: '性能数据暂不可用',
      resultRecord: {
        metric: 'disk',
        time_range: '6h',
        data: [],
      },
    })

    expect(model.shell.status).toBe('failed')
    expect(model.shell.title).toBe('磁盘 性能趋势')
    expect(model.summary).toBe('性能数据暂不可用')
    expect(model.summaryTone).toBe('failed')
    expect(model.stats).toEqual([
      { key: 'current', label: '当前', value: '0%' },
      { key: 'average', label: '平均', value: '0%' },
      { key: 'peak', label: '峰值', value: '0%' },
    ])
  })
})
