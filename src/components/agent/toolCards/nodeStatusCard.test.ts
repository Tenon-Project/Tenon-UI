import { describe, expect, it } from 'vitest'
import { buildNodeStatusCardModel } from './nodeStatusCard.ts'

describe('NodeStatusToolCard model', () => {
  it('normalizes a running node status request for the v2 agent card design', () => {
    const model = buildNodeStatusCardModel({
      title: '获取节点状态',
      name: 'get_node_status',
      icon: 'mdi-server-network-outline',
      status: 'running',
      statusLabel: '调用中',
      tone: 'read',
      duration: '0.5s',
      args: {
        node_uuid: 'a81f3e84-9b3a-4b7f-b72d-4dc35b0f92c4',
      },
      metadata: {
        progress: 55,
      },
      resultRecord: {
        name: 'prod-node-12',
      },
    })

    expect(model.running).toBe(true)
    expect(model.shell.title).toBe('获取节点状态')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.duration).toBe('0.5s')
    expect(model.requestRows).toEqual([
      { key: 'node', icon: 'mdi-server-network', label: '节点', value: 'prod-node-12' },
      { key: 'uuid', icon: 'mdi-pound-box-outline', label: '节点 UUID', value: 'a81f...92c4', monospace: true },
    ])
    expect(model.progress).toBe(55)
    expect(model.runningText).toBe('正在读取节点状态...')
  })

  it('normalizes an online node status result for the v2 agent card design', () => {
    const model = buildNodeStatusCardModel({
      title: '节点状态',
      name: 'get_node_status',
      icon: 'mdi-server-network-outline',
      status: 'completed',
      statusLabel: '已完成',
      tone: 'read',
      duration: '0.9s',
      metadata: {
        now: '2026-06-20T08:00:08+08:00',
      },
      resultRecord: {
        name: 'prod-node-12',
        online: true,
        ip: '10.20.1.12',
        os: 'Ubuntu 24.04',
        cpu_usage: 42,
        memory_usage: 68,
        disk_usage: 71,
        last_heartbeat: '2026-06-20T08:00:00+08:00',
      },
    })

    expect(model.shell.title).toBe('节点状态')
    expect(model.shell.name).toBe('get_node_status')
    expect(model.shell.statusLabel).toBe('已完成')
    expect(model.shell.duration).toBe('0.9s')
    expect(model.connectionLabel).toBe('在线')
    expect(model.connectionTone).toBe('online')
    expect(model.nodeName).toBe('prod-node-12')
    expect(model.ip).toBe('10.20.1.12')
    expect(model.metrics).toEqual([
      { key: 'cpu', label: 'CPU', value: '42%', rate: 42, icon: 'mdi-chip' },
      { key: 'memory', label: '内存', value: '68%', rate: 68, icon: 'mdi-memory' },
      { key: 'disk', label: '磁盘', value: '71%', rate: 71, icon: 'mdi-harddisk' },
    ])
    expect(model.footerItems).toEqual(['Ubuntu 24.04', '心跳 8 秒前'])
  })

  it('keeps long node names and raw fallback values available for browser checks', () => {
    const model = buildNodeStatusCardModel({
      status: 'completed',
      resultRecord: {
        name: 'prod-cluster-a-edge-node-with-extra-long-identifier-0007',
        online: true,
        ip: 'fd00:10:20:30:40:50:60:70',
        os: 'Kylin Server V10 LoongArch64',
        cpu_usage: 0.126,
        memory_usage: 0.64,
        disk_usage: 92.4,
        last_heartbeat_label: '心跳刚刚更新',
      },
    })

    expect(model.nodeName).toBe('prod-cluster-a-edge-node-with-extra-long-identifier-0007')
    expect(model.ip).toBe('fd00:10:20:30:40:50:60:70')
    expect(model.metrics[0].value).toBe('13%')
    expect(model.metrics[1].value).toBe('64%')
    expect(model.metrics[2].value).toBe('92%')
    expect(model.footerItems).toEqual(['Kylin Server V10 LoongArch64', '心跳刚刚更新'])
  })

  it('uses failed and offline tones when the node status cannot be loaded', () => {
    const model = buildNodeStatusCardModel({
      status: 'failed',
      statusLabel: '执行失败',
      tone: 'failed',
      error: '节点状态暂不可用',
      resultRecord: {
        online: false,
      },
    })

    expect(model.shell.status).toBe('failed')
    expect(model.connectionLabel).toBe('离线')
    expect(model.connectionTone).toBe('offline')
    expect(model.summary).toBe('节点状态暂不可用')
    expect(model.summaryTone).toBe('failed')
  })
})
