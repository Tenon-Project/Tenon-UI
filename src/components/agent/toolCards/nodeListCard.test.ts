import { describe, expect, it } from 'vitest'

import en from '@/i18n/locales/en'
import { buildNodeListCardModel, defaultNodeListCardText } from './nodeListCard.ts'

describe('NodeListToolCard model', () => {
  it('normalizes node rows and aggregate counters', () => {
    const model = buildNodeListCardModel({
      title: '节点列表',
      name: 'list_nodes',
      icon: 'mdi-server-network',
      status: 'completed',
      statusLabel: '已完成',
      duration: '0.9s',
      resultRecord: {
        total: 24,
        online_nodes: 22,
        offline_nodes: 2,
        nodes: [
          { name: 'prod-node-01', group_names: ['生产集群'], os: 'Ubuntu 24.04', online: true },
          { name: 'prod-node-18', group_names: ['边缘集群'], os: 'Rocky 9', status: 'offline' },
        ],
      },
    })

    expect(model.shell.title).toBe('节点列表')
    expect(model.shell.name).toBe('list_nodes')
    expect(model.shell.status).toBe('completed')
    expect(model.nodes).toEqual([
      { id: 'prod-node-01', name: 'prod-node-01', cluster: '生产集群', system: 'Ubuntu 24.04', online: true, statusLabel: '在线' },
      { id: 'prod-node-18', name: 'prod-node-18', cluster: '边缘集群', system: 'Rocky 9', online: false, statusLabel: '离线' },
    ])
    expect(model.total).toBe(24)
    expect(model.online).toBe(22)
    expect(model.offline).toBe(2)
    expect(model.footerText).toBe('共 24 个节点')
    expect(model.actionLabel).toBe('查看全部节点')
  })

  it('shows "-" when a node has no cluster name instead of a bare group id', () => {
    const model = buildNodeListCardModel({
      name: 'list_nodes',
      resultRecord: {
        nodes: [
          { name: 'no-group-node', online: true, group_ids: [7] },
          { name: 'multi-group', online: true, group_names: ['集群A', '集群B'] },
        ],
      },
    })

    expect(model.nodes[0].cluster).toBe('-')
    expect(model.nodes[1].cluster).toBe('集群A、集群B')
  })

  it('falls back to row counts and recognizes Chinese online statuses', () => {
    const model = buildNodeListCardModel({
      name: 'list_nodes',
      resultRecord: {
        nodes: [
          { hostname: 'edge-a', group_names: ['边缘集群'], platform: 'Kylin V10', state: '正常' },
          { hostname: 'edge-b', platform: 'Rocky 9', state: '离线' },
        ],
      },
    })

    expect(model.total).toBe(2)
    expect(model.online).toBe(1)
    expect(model.offline).toBe(1)
    expect(model.nodes.map((node) => node.online)).toEqual([true, false])
  })

  it('normalizes running list requests into the invocation progress state', () => {
    const model = buildNodeListCardModel({
      title: '列出节点',
      name: 'list_nodes',
      status: 'running',
      statusLabel: '调用中',
      duration: '0.4s',
      args: {
        only_online: false,
        permission_scope: '生产集群',
      },
      metadata: {
        progress: 62,
      },
    })

    expect(model.shell.title).toBe('列出节点')
    expect(model.shell.status).toBe('running')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.running).toBe(true)
    expect(model.filters).toEqual([
      { icon: 'mdi-account-outline', label: '仅在线节点', value: '否' },
    ])
    expect(model.progress).toBe(62)
    expect(model.runningText).toBe('正在查询节点列表...')
  })

  it('falls back to zh-CN texts when no translator is injected (legacy callers)', () => {
    const model = buildNodeListCardModel({ name: 'list_nodes' })

    expect(model.shell.statusLabel).toBe('已完成')
    expect(model.actionLabel).toBe('查看全部节点')
    expect(model.footerText).toBe('共 0 个节点')
  })

  it('translates UI text through the injected translator with param interpolation', () => {
    const enMessages = (en as unknown as Record<string, unknown>).agent as Record<string, unknown>
    const cwd = enMessages.nodeListCard as Record<string, string>
    const model = buildNodeListCardModel(
      {
        name: 'list_nodes',
        status: 'running',
        resultRecord: { total: 5, online_nodes: 5, nodes: [{ name: 'n1', online: true }] },
        args: { only_online: true },
      },
      (key: string, params?: Record<string, unknown>) => {
        const value = (cwd as Record<string, string>)[key.slice('agent.nodeListCard.'.length)]
        if (!value) return key
        return params ? value.replace(/\{(\w+)\}/g, (p, k: string) => (k in params ? String(params[k]) : p)) : value
      },
    )

    expect(model.shell.title).toBe('Node List')
    expect(model.shell.statusLabel).toBe('Running')
    expect(model.nodes[0].statusLabel).toBe('Online')
    expect(model.filters[0].label).toBe('Online nodes only')
    expect(model.filters[0].value).toBe('Yes')
    expect(model.runningText).toBe('Querying the node list…')
    expect(model.footerText).toBe('5 nodes in total')
    expect(model.actionLabel).toBe('View all nodes')
  })

  it('defaultNodeListCardText interpolates {total} and roundtrips all 12 keys', () => {
    expect(defaultNodeListCardText('agent.nodeListCard.footer', { total: 42 })).toBe('共 42 个节点')
    // 未注册 key 不渲染裸占位符（渲染安全性）
    expect(defaultNodeListCardText('agent.nodeListCard.unknown')).toBe('agent.nodeListCard.unknown')
    // 缺省翻译器覆盖语言包全部 12 键（漏注册时组件侧可回落）
    const enKeys = Object.keys((en as { agent: { nodeListCard: Record<string, string> } }).agent.nodeListCard)
    expect(enKeys).toHaveLength(12)
    for (const key of enKeys) {
      expect(defaultNodeListCardText(`agent.nodeListCard.${key}`, { total: 1 })).not.toMatch(/\{total\}/)
    }
  })
})
