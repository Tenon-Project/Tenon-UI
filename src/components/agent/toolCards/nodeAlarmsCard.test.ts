import { describe, expect, it } from 'vitest'
import { buildNodeAlarmsCardModel } from './nodeAlarmsCard.ts'

describe('NodeAlarmsToolCard model', () => {
  it('normalizes running alarm query details for the v2 agent card design', () => {
    const model = buildNodeAlarmsCardModel({
      title: '获取节点告警',
      name: 'get_node_alarms',
      icon: 'mdi-bell-outline',
      status: 'running',
      statusLabel: '调用中',
      tone: 'read',
      duration: '0.4s',
      args: {
        node_scope: '全部节点',
        status: 'active',
        limit: 20,
      },
      metadata: {
        progress: 64,
      },
    })

    expect(model.running).toBe(true)
    expect(model.shell.title).toBe('获取节点告警')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.duration).toBe('0.4s')
    expect(model.requestRows).toEqual([
      { icon: 'mdi-sitemap-outline', label: '节点范围', value: '全部节点' },
      { icon: 'mdi-pulse', label: '状态', value: '活跃告警' },
      { icon: 'mdi-format-list-bulleted', label: '数量限制', value: '20' },
    ])
    expect(model.progress).toBe(64)
    expect(model.runningText).toBe('正在查询节点事件...')
  })

  it('normalizes node alarm events and count for the v2 agent card design', () => {
    const model = buildNodeAlarmsCardModel({
      title: '节点告警',
      name: 'get_node_alarms',
      icon: 'mdi-bell-outline',
      status: 'completed',
      tone: 'read',
      duration: '0.7s',
      resultRecord: {
        total: 3,
        events: [
          { id: 'a1', severity: 'critical', node_name: 'prod-node-07', message: '磁盘使用率 96%', time: '2 分钟前' },
          { id: 'a2', severity: 'warning', node_name: 'prod-node-12', message: 'CPU 峰值 92%', time: '8 分钟前' },
          { id: 'a3', severity: 'info', node_name: 'prod-node-18', message: '网络丢包率升高', time: '15 分钟前' },
        ],
      },
    })

    expect(model.shell.title).toBe('节点告警')
    expect(model.shell.name).toBe('get_node_alarms')
    expect(model.shell.statusLabel).toBe('发现 3 条')
    expect(model.shell.tone).toBe('write')
    expect(model.shell.duration).toBe('0.7s')
    expect(model.alarms).toEqual([
      { id: 'a1', severity: '严重', tone: 'danger', title: 'prod-node-07 · 磁盘使用率 96%', time: '2 分钟前' },
      { id: 'a2', severity: '警告', tone: 'warning', title: 'prod-node-12 · CPU 峰值 92%', time: '8 分钟前' },
      { id: 'a3', severity: '提示', tone: 'info', title: 'prod-node-18 · 网络丢包率升高', time: '15 分钟前' },
    ])
    expect(model.actionLabel).toBe('查看全部告警')
  })

  it('keeps long alarm titles bounded to the first three visible rows', () => {
    const model = buildNodeAlarmsCardModel({
      status: 'completed',
      resultRecord: {
        total: 5,
        alarms: [
          { severity: '严重', node: 'prod-cluster-a-edge-node-with-extra-long-identifier-0007', title: '磁盘卷 /data/archive/2026 使用率持续高于 96%', time: '刚刚' },
          { severity: 'warning', node: 'prod-node-12', title: 'CPU 峰值 92%', time: '8 分钟前' },
          { severity: 'info', node: 'prod-node-18', title: '网络丢包率升高', time: '15 分钟前' },
          { severity: 'info', node: 'prod-node-20', title: '已隐藏的第 4 条', time: '20 分钟前' },
        ],
      },
    })

    expect(model.shell.statusLabel).toBe('发现 5 条')
    expect(model.alarms).toHaveLength(3)
    expect(model.alarms[0].title).toContain('prod-cluster-a-edge-node-with-extra-long-identifier-0007')
  })

  it('uses empty and failed states when alarms are unavailable', () => {
    const empty = buildNodeAlarmsCardModel({
      status: 'completed',
      resultRecord: {
        events: [],
        total: 0,
      },
    })
    expect(empty.shell.statusLabel).toBe('无告警')
    expect(empty.emptyLabel).toBe('暂无告警')

    const failed = buildNodeAlarmsCardModel({
      status: 'failed',
      statusLabel: '执行失败',
      tone: 'failed',
      error: '告警数据暂不可用',
      resultRecord: {},
    })
    expect(failed.shell.status).toBe('failed')
    expect(failed.summary).toBe('告警数据暂不可用')
    expect(failed.summaryTone).toBe('failed')
  })
})
