import { describe, expect, it } from 'vitest'

import { buildNetworkStatsCardModel } from './networkStatsCard.ts'

describe('NetworkStatsToolCard model', () => {
  it('normalizes running requests into the design input panel', () => {
    const model = buildNetworkStatsCardModel({
      title: '获取网络统计',
      name: 'get_network_stats',
      status: 'running',
      statusLabel: '调用中',
      duration: '0.5s',
      args: {
        node_name: 'prod-node-12',
        interface_scope: '全部接口',
        permission: 'node.info',
      },
      metadata: {
        progress: 55,
      },
      resultRecord: {
        node_name: 'prod-node-18',
        interfaces: [{ name: 'eth0', rx_rate: '18 MB/s' }],
      },
    })

    expect(model.shell.title).toBe('获取网络统计')
    expect(model.shell.status).toBe('running')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.riskLevel).toBe('')
    expect(model.running).toBe(true)
    expect(model.requestRows).toEqual([
      { icon: 'mdi-server-network', label: '节点', value: 'prod-node-12' },
      { icon: 'mdi-expansion-card', label: '网卡', value: '全部接口' },
      { icon: 'mdi-shield-key-outline', label: '权限', value: 'node.info' },
    ])
    expect(model.progress).toBe(55)
    expect(model.runningText).toBe('正在读取网络接口流量...')
    expect(model.interfaces).toHaveLength(0)
    expect(model.footerText).toBe('')
  })

  it('normalizes failed network stats reads into an actionable error card', () => {
    const model = buildNetworkStatsCardModel({
      title: '网络统计',
      name: 'get_network_stats',
      icon: 'mdi-lan',
      status: 'failed',
      statusLabel: '执行失败',
      duration: '1.1s',
      error: '无法读取节点网络指标',
      resultRecord: {
        reason: '节点 prod-node-18 暂时离线',
        code: 'NODE_OFFLINE',
      },
    })

    expect(model.shell.title).toBe('网络统计')
    expect(model.shell.name).toBe('get_network_stats')
    expect(model.shell.status).toBe('failed')
    expect(model.shell.statusLabel).toBe('执行失败')
    expect(model.shell.tone).toBe('failed')
    expect(model.errorTitle).toBe('无法读取节点网络指标')
    expect(model.reason).toBe('节点 prod-node-18 暂时离线')
    expect(model.code).toBe('NODE_OFFLINE')
    expect(model.primaryAction).toBe('重试')
    expect(model.secondaryAction).toBe('查看节点状态')
  })

  it('keeps successful interface rows for the normal result card', () => {
    const model = buildNetworkStatsCardModel({
      title: '网络统计',
      name: 'get_network_stats',
      status: 'completed',
      statusLabel: '已完成',
      args: {
        node_uuid: 'prod-node-12',
      },
      resultRecord: {
        node_name: 'prod-node-12',
        interfaces: [
          { name: 'eth0', rx_rate: '18.4 MB/s', tx_rate: '6.2 MB/s', loss_rate: 0.02 },
          { name: 'eth1', rx_rate: '2.1 MB/s', tx_rate: '1.8 MB/s', loss_rate: 0 },
          { name: 'docker0', rx_rate: '640 KB/s', tx_rate: '590 KB/s', loss_rate: 0 },
        ],
      },
    })

    expect(model.shell.status).toBe('completed')
    expect(model.nodeName).toBe('prod-node-12')
    expect(model.interfaces).toHaveLength(3)
    expect(model.interfaces[0]).toMatchObject({
      name: 'eth0',
      rx: '18.4 MB/s',
      tx: '6.2 MB/s',
      loss: '0.02%',
    })
    expect(model.footerText).toBe('网络状态稳定')
  })
})
