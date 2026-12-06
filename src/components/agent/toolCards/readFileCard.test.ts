import { describe, expect, it } from 'vitest'
import { buildReadFileCardModel } from './readFileCard.ts'

describe('ReadFileToolCard model', () => {
  it('renders read_file running as a blue call card', () => {
    const model = buildReadFileCardModel({
      title: '读取文件',
      name: 'read_file',
      status: 'running',
      duration: '0.4s',
      args: {
        node_uuid: 'prod-node-12',
        path: '/var/log/nginx/error.log',
      },
      metadata: {
        progress: 64,
      },
    })

    expect(model.shell.title).toBe('读取文件')
    expect(model.shell.status).toBe('running')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.riskLevel).toBe('')
    expect(model.running).toBe(true)
    expect(model.requestRows[0].value).toBe('prod-node-12')
    expect(model.requestRows[1].value).toBe('/var/log/nginx/error.log')
    expect(model.progress).toBe(64)
    expect(model.runningText).toBe('正在请求文件内容...')
  })

  it('normalizes successful read results', () => {
    const model = buildReadFileCardModel({
      name: 'read_file',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-12',
        path: '/var/log/nginx/error.log',
      },
      resultRecord: {
        data: {
          path: '/var/log/nginx/error.log',
          name: 'error.log',
          size: 2048,
          encoding: 'utf-8',
          content: 'line 1\\nline 2',
        },
      },
    })

    expect(model.mode).toBe('result')
    expect(model.shell.title).toBe('文件内容')
    expect(model.shell.statusLabel).toBe('已读取')
    expect(model.fileName).toBe('error.log')
    expect(model.fileSize).toBe('2.0 KB')
    expect(model.encoding).toBe('utf-8')
    expect(model.contentPreview).toBe('line 1\nline 2')
    expect(model.actionLabel).toBe('复制内容')
  })

  it('unwraps cached async read results', () => {
    const model = buildReadFileCardModel({
      name: 'read_file',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-12',
        path: '/tmp/app.log',
      },
      resultRecord: {
        result: {
          result: {
            request_id: 'req-read-1',
            action: 'read',
            ok: true,
            data: {
              name: 'app.log',
              size: 3,
              content: 'ok',
            },
          },
        },
      },
    })

    expect(model.mode).toBe('result')
    expect(model.fileName).toBe('app.log')
    expect(model.contentPreview).toBe('ok')
  })

  it('shows dispatched requests while waiting for node content', () => {
    const model = buildReadFileCardModel({
      name: 'read_file',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-12',
        path: '/tmp/app.log',
      },
      resultRecord: {
        request_id: 'req-read-1',
        status: 'dispatched',
      },
    })

    expect(model.mode).toBe('dispatched')
    expect(model.requestId).toBe('req-read-1')
    expect(model.actionLabel).toBe('查询节点操作结果')
  })

  it('renders file manager read errors as failed state', () => {
    const model = buildReadFileCardModel({
      name: 'read_file',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-13',
        path: '/missing.log',
      },
      resultRecord: {
        ok: false,
        error: '文件不存在',
      },
    })

    expect(model.mode).toBe('failed')
    expect(model.shell.status).toBe('failed')
    expect(model.reason).toBe('文件不存在')
  })
})
