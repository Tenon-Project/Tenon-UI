import { describe, expect, it } from 'vitest'
import { buildProcessListCardModel } from './processListCard.ts'

describe('ProcessListToolCard model', () => {
  it('normalizes running requests into the design input panel', () => {
    const model = buildProcessListCardModel({
      title: '获取进程列表',
      name: 'get_process_list',
      status: 'running',
      statusLabel: '调用中',
      duration: '0.5s',
      args: {
        node_name: 'prod-node-12',
        sort_by: 'cpu',
        limit: 20,
      },
      metadata: {
        progress: 49,
      },
      resultRecord: {
        total: 126,
        processes: [{ pid: 1842, name: 'nginx', cpu: 18.4, memory: 2.1 }],
      },
    })

    expect(model.shell.title).toBe('获取进程列表')
    expect(model.shell.status).toBe('running')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.riskLevel).toBe('')
    expect(model.running).toBe(true)
    expect(model.requestRows).toEqual([
      { icon: 'mdi-server-network', label: '节点', value: 'prod-node-12' },
      { icon: 'mdi-sort-ascending', label: '排序', value: 'CPU 使用率' },
      { icon: 'mdi-pound', label: '数量限制', value: '20' },
    ])
    expect(model.progress).toBe(49)
    expect(model.runningText).toBe('正在读取进程列表...')
    expect(model.processes).toHaveLength(0)
    expect(model.summary).toBe('')
  })

  it('normalizes process rows and summary for the v2 agent card design', () => {
    const model = buildProcessListCardModel({
      title: '进程列表',
      name: 'get_process_list',
      icon: 'mdi-format-list-bulleted',
      status: 'completed',
      statusLabel: '已完成',
      tone: 'read',
      duration: '0.8s',
      args: {
        sort_by: 'cpu',
      },
      resultRecord: {
        total: 126,
        processes: [
          { pid: 1842, name: 'nginx', cpu: 18.4, memory: 2.1 },
          { pid: 9231, name: 'python', cpu: 12.8, memory: 6.7 },
          { pid: 761, name: 'dockerd', cpu: 8.6, memory: 3.9 },
          { pid: 112, name: 'redis-server', cpu: 3.2, memory: 1.4 },
          { pid: 301, name: 'hidden-worker', cpu: 1.1, memory: 0.4 },
        ],
      },
    })

    expect(model.shell.title).toBe('进程列表')
    expect(model.shell.name).toBe('get_process_list')
    expect(model.shell.statusLabel).toBe('已完成')
    expect(model.shell.duration).toBe('0.8s')
    expect(model.sortLabel).toBe('按 CPU 排序')
    expect(model.summary).toBe('共 126 个进程，仅展示前 4 项')
    expect(model.processes).toEqual([
      { id: '1842', pid: '1842', name: 'nginx', cpu: '18.4%', memory: '2.1%' },
      { id: '9231', pid: '9231', name: 'python', cpu: '12.8%', memory: '6.7%' },
      { id: '761', pid: '761', name: 'dockerd', cpu: '8.6%', memory: '3.9%' },
      { id: '112', pid: '112', name: 'redis-server', cpu: '3.2%', memory: '1.4%' },
    ])
  })

  it('keeps long process names bounded to visible rows', () => {
    const model = buildProcessListCardModel({
      status: 'completed',
      args: {
        sort_by: 'memory',
      },
      resultRecord: {
        processes: [
          { pid: 4401, command: 'python manage.py run_long_background_collector_for_cluster_edge_nodes', cpu_percent: 0.126, memory_percent: 0.64 },
        ],
      },
    })

    expect(model.sortLabel).toBe('按 内存 排序')
    expect(model.summary).toBe('共 1 个进程，仅展示前 1 项')
    expect(model.processes[0].name).toContain('run_long_background_collector')
    expect(model.processes[0].cpu).toBe('12.6%')
    expect(model.processes[0].memory).toBe('64%')
  })

  it('uses empty and failed states when process data is unavailable', () => {
    const empty = buildProcessListCardModel({
      status: 'completed',
      resultRecord: {
        processes: [],
        total: 0,
      },
    })
    expect(empty.emptyLabel).toBe('没有进程数据')
    expect(empty.summary).toBe('共 0 个进程，仅展示前 0 项')

    const failed = buildProcessListCardModel({
      status: 'failed',
      statusLabel: '执行失败',
      tone: 'failed',
      error: '进程数据暂不可用',
      resultRecord: {},
    })
    expect(failed.shell.status).toBe('failed')
    expect(failed.summary).toBe('进程数据暂不可用')
    expect(failed.summaryTone).toBe('failed')
  })
})
