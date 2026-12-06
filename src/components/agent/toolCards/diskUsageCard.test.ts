import { describe, expect, it } from 'vitest'

import { buildDiskUsageCardModel } from './diskUsageCard.ts'

describe('DiskUsageToolCard model', () => {
  it('normalizes running disk usage request details for the v2 agent card design', () => {
    const model = buildDiskUsageCardModel({
      title: '获取磁盘使用',
      name: 'get_disk_usage',
      icon: 'mdi-harddisk',
      status: 'running',
      statusLabel: '调用中',
      duration: '0.4s',
      args: {
        node_name: 'prod-node-12',
        scope: '全部分区',
        permission: 'node.info',
      },
      metadata: {
        progress: 42,
      },
    })

    expect(model.running).toBe(true)
    expect(model.shell.title).toBe('获取磁盘使用')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.duration).toBe('0.4s')
    expect(model.requestRows).toEqual([
      { icon: 'mdi-server-network', label: '节点', value: 'prod-node-12' },
      { icon: 'mdi-clock-outline', label: '范围', value: '全部分区' },
      { icon: 'mdi-shield-key-outline', label: '权限', value: 'node.info' },
    ])
    expect(model.progress).toBe(42)
    expect(model.runningText).toBe('正在读取磁盘指标...')
  })

  it('normalizes disk usage rows and warning suggestion', () => {
    const model = buildDiskUsageCardModel({
      title: '磁盘使用',
      name: 'get_disk_usage',
      icon: 'mdi-harddisk',
      status: 'completed',
      statusLabel: '已完成',
      duration: '0.6s',
      args: {
        node_uuid: 'prod-node-12',
      },
      resultRecord: {
        node_name: 'prod-node-12',
        disks: [
          { mount: '/', used_percent: 63, used: '71G', total: '120G' },
          { mount: '/data', used_percent: 82, used: '410G', total: '500G' },
          { mount: '/var/log', used_percent: 48, used: '24G', total: '50G' },
        ],
      },
    })

    expect(model.shell.title).toBe('磁盘使用')
    expect(model.shell.name).toBe('get_disk_usage')
    expect(model.shell.status).toBe('completed')
    expect(model.nodeName).toBe('prod-node-12')
    expect(model.disks).toEqual([
      { mount: '/', percent: 63, used: '71G', total: '120G', tone: 'success' },
      { mount: '/data', percent: 82, used: '410G', total: '500G', tone: 'warning' },
      { mount: '/var/log', percent: 48, used: '24G', total: '50G', tone: 'success' },
    ])
    expect(model.suggestion).toBe('建议关注 /data 分区容量。')
    expect(model.suggestionTone).toBe('warning')
  })

  it('uses normal suggestion when no mount is near capacity', () => {
    const model = buildDiskUsageCardModel({
      name: 'get_disk_usage',
      resultRecord: {
        disks: [
          { mountpoint: '/', usage: 0.32, used_size: '32G', total_size: '100G' },
        ],
      },
    })

    expect(model.disks[0].percent).toBe(32)
    expect(model.disks[0].tone).toBe('success')
    expect(model.suggestion).toBe('磁盘容量处于正常范围。')
    expect(model.suggestionTone).toBe('normal')
  })
})
