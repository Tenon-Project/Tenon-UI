import { describe, expect, it } from 'vitest'

import { buildDownloadApprovalCardModel } from './downloadApprovalCard.ts'

describe('DownloadApprovalToolCard model', () => {
  it('renders download_file running state as a node file request', () => {
    const model = buildDownloadApprovalCardModel({
      title: '下载文件',
      name: 'download_file',
      status: 'running',
      statusLabel: '调用中',
      duration: '0.4s',
      args: {
        node_uuid: 'prod-node-12',
        remote_path: '/var/log/nginx/error.log',
      },
      metadata: {
        progress: 49,
      },
    })

    expect(model.mode).toBe('running')
    expect(model.shell.status).toBe('running')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.riskLevel).toBe('')
    expect(model.rows[0].value).toBe('prod-node-12')
    expect(model.rows[1].value).toBe('/var/log/nginx/error.log')
    expect(model.progress).toBe(49)
    expect(model.runningText).toBe('正在请求节点文件下载...')
  })

  it('keeps waiting approvals on the danger boundary', () => {
    const model = buildDownloadApprovalCardModel({
      name: 'download_file',
      status: 'waiting_approval',
      args: {
        node_uuid: 'prod-node-12',
        remote_path: '/etc/ssl/private.key',
      },
    })

    expect(model.mode).toBe('approval')
    expect(model.shell.tone).toBe('danger')
    expect(model.shell.riskLevel).toBe('danger')
    expect(model.warningText).toContain('密钥')
    expect(model.footerText).toBe('请在确认弹窗中处理审批')
  })

  it('normalizes returned node file content', () => {
    const model = buildDownloadApprovalCardModel({
      name: 'download_file',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-12',
        remote_path: '/var/log/nginx/error.log',
      },
      resultRecord: {
        result: {
          data: {
          path: '/var/log/nginx/error.log',
          name: 'error.log',
          size: 4096,
          encoding: 'utf-8',
          content: 'line 1\\nline 2',
          },
        },
      },
    })

    expect(model.mode).toBe('result')
    expect(model.shell.title).toBe('文件下载结果')
    expect(model.shell.statusTone).toBe('success')
    expect(model.metaRows[0].value).toBe('error.log')
    expect(model.metaRows[1].value).toBe('4.0 KB')
    expect(model.contentPreview).toBe('line 1\nline 2')
    expect(model.actionLabel).toBe('复制内容')
  })

  it('renders node download errors as failed state', () => {
    const model = buildDownloadApprovalCardModel({
      name: 'download_file',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-13',
        remote_path: '/missing.log',
      },
      resultRecord: {
        ok: false,
        error: '文件不存在',
      },
    })

    expect(model.mode).toBe('failed')
    expect(model.shell.status).toBe('failed')
    expect(model.errorText).toBe('文件不存在')
  })
})
