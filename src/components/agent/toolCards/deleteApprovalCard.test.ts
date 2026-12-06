import { describe, expect, it } from 'vitest'

import { buildDeleteApprovalCardModel } from './deleteApprovalCard.ts'

describe('DeleteApprovalToolCard model', () => {
  it('normalizes delete_file approval requests into an irreversible delete card', () => {
    const model = buildDeleteApprovalCardModel({
      title: '删除文件',
      name: 'delete_file',
      icon: 'mdi-file-remove-outline',
      status: 'running',
      statusLabel: '执行中',
      riskLevel: 'danger',
      args: {
        node_uuid: 'prod-node-12',
        path: '/var/log/archive/app-2026-05.log',
      },
      metadata: {
        expires_in_seconds: 298,
      },
    })

    expect(model.shell).toMatchObject({
      title: '删除文件',
      name: 'delete_file',
      status: 'waiting_approval',
      statusLabel: '等待审批',
      tone: 'danger',
      riskLevel: 'danger',
    })
    expect(model.mode).toBe('approval')
    expect(model.node).toBe('prod-node-12')
    expect(model.path).toBe('/var/log/archive/app-2026-05.log')
    expect(model.impact).toBe('文件删除后无法恢复')
    expect(model.warningText).toBe('请确认该路径不包含业务数据。')
    expect(model.deadlineLabel).toBe('4:58 后自动拒绝')
    expect(model.cancelLabel).toBe('取消')
    expect(model.confirmLabel).toBe('确认删除')
  })

  it('normalizes dispatched delete results without keeping approval actions', () => {
    const model = buildDeleteApprovalCardModel({
      name: 'delete_file',
      status: 'completed',
      duration: '0.9s',
      args: {
        node_uuid: 'prod-node-12',
        path: '/var/log/archive/app-2026-05.log',
      },
      resultRecord: {
        request_id: 'delete-request-001',
        status: 'dispatched',
        message: '节点异步操作已下发，请使用 get_node_operation_result 查询结果',
      },
    })

    expect(model.mode).toBe('deleted')
    expect(model.shell).toMatchObject({
      title: '文件删除结果',
      status: 'completed',
      statusLabel: '已完成',
      tone: 'read',
      riskLevel: '',
      statusTone: 'success',
      accentTone: 'success',
      iconTone: 'success',
    })
    expect(model.resultText).toBe('节点异步操作已下发，请使用 get_node_operation_result 查询结果')
    expect(model.actionLabel).toBe('查看节点结果')
  })

  it('normalizes failed delete results into an error card', () => {
    const model = buildDeleteApprovalCardModel({
      name: 'delete_file',
      status: 'failed',
      statusLabel: '删除失败',
      args: {
        node_uuid: 'prod-node-12',
        path: '/var/log/archive/app-2026-05.log',
      },
      resultRecord: {
        reason: '审批窗口已过期',
      },
    })

    expect(model.mode).toBe('failed')
    expect(model.shell).toMatchObject({
      title: '删除失败',
      status: 'failed',
      statusLabel: '删除失败',
      tone: 'failed',
      riskLevel: '',
    })
    expect(model.errorText).toBe('审批窗口已过期')
    expect(model.actionLabel).toBe('')
  })
})
