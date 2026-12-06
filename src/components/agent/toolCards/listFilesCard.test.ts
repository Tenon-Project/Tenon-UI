import { describe, expect, it } from 'vitest'
import { buildListFilesCardModel } from './listFilesCard.ts'

describe('ListFilesToolCard model', () => {
  it('renders list_files running as a blue call card', () => {
    const model = buildListFilesCardModel({
      title: '列出文件',
      name: 'list_files',
      status: 'running',
      duration: '0.4s',
      args: {
        node_uuid: 'prod-node-12',
        path: '/var/log',
      },
      metadata: {
        progress: 60,
      },
    })

    expect(model.shell.title).toBe('列出文件')
    expect(model.shell.status).toBe('running')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.tone).toBe('read')
    expect(model.shell.riskLevel).toBe('')
    expect(model.running).toBe(true)
    expect(model.requestRows[0].value).toBe('prod-node-12')
    expect(model.requestRows[1].value).toBe('/var/log')
    expect(model.progress).toBe(60)
    expect(model.runningText).toBe('正在请求节点文件列表...')
  })

  it('normalizes successful file manager entries', () => {
    const model = buildListFilesCardModel({
      title: '文件列表',
      name: 'list_files',
      status: 'completed',
      duration: '0.7s',
      args: {
        node_uuid: 'prod-node-12',
        path: '/var/log',
      },
      resultRecord: {
        data: {
          entries: [
            { name: 'nginx', path: '/var/log/nginx', type: 'dir', size: 4096, mode: '0o755' },
            { name: 'syslog', path: '/var/log/syslog', type: 'file', size: 19084083, mode: '0o644' },
          ],
        },
      },
    })

    expect(model.shell.status).toBe('completed')
    expect(model.shell.statusLabel).toBe('已完成')
    expect(model.shell.riskLevel).toBe('read')
    expect(model.shell.statusTone).toBe('success')
    expect(model.mode).toBe('result')
    expect(model.entries).toHaveLength(2)
    expect(model.entries[0]).toMatchObject({ name: 'nginx', typeLabel: '目录', size: '-', mode: '0755' })
    expect(model.entries[1]).toMatchObject({ name: 'syslog', typeLabel: '文件', size: '18.2 MB', mode: '0644' })
    expect(model.footerText).toBe('共 2 项')
    expect(model.actionLabel).toBe('查看全部文件')
  })

  it('unwraps cached node operation results from the async bridge', () => {
    const model = buildListFilesCardModel({
      name: 'list_files',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-12',
        path: '/var/log',
      },
      resultRecord: {
        result: {
          result: {
            request_id: 'req-1',
            action: 'list',
            ok: true,
            data: {
              entries: [{ name: 'auth.log', path: '/var/log/auth.log', type: 'file', size: 1024, mode: '640' }],
            },
          },
        },
      },
    })

    expect(model.mode).toBe('result')
    expect(model.entries[0]).toMatchObject({ name: 'auth.log', size: '1.0 KB', mode: '0640' })
  })

  it('shows dispatched requests when the async node result is not ready yet', () => {
    const model = buildListFilesCardModel({
      name: 'list_files',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-12',
        path: '/var/log',
      },
      resultRecord: {
        request_id: 'req-file-1',
        status: 'dispatched',
      },
    })

    expect(model.mode).toBe('dispatched')
    expect(model.shell.statusLabel).toBe('已下发')
    expect(model.requestId).toBe('req-file-1')
    expect(model.actionLabel).toBe('查询节点操作结果')
  })

  it('renders file manager errors as failed state', () => {
    const model = buildListFilesCardModel({
      name: 'list_files',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-13',
        path: '/missing',
      },
      resultRecord: {
        ok: false,
        error: '路径不存在',
      },
    })

    expect(model.mode).toBe('failed')
    expect(model.shell.status).toBe('failed')
    expect(model.reason).toBe('路径不存在')
  })
})
