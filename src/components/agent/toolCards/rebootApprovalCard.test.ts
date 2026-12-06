import { describe, expect, it } from 'vitest'
import { buildRebootApprovalCardModel } from './rebootApprovalCard.ts'

describe('RebootApprovalToolCard model', () => {
  it('normalizes reboot approval details with 2FA and expiry metadata', () => {
    const model = buildRebootApprovalCardModel({
      key: 'reboot_node',
      name: 'reboot_node',
      status: 'running',
      statusLabel: '执行中',
      riskLevel: 'system',
      args: {
        node_uuid: 'prod-node-12',
      },
      resultRecord: {
        ip: '10.20.1.12',
      },
      metadata: {
        expires_in_seconds: 298,
      },
    })

    expect(model.shellStatus).toBe('waiting_approval')
    expect(model.statusLabel).toBe('等待确认')
    expect(model.riskLabel).toBe('系统级')
    expect(model.node).toBe('prod-node-12')
    expect(model.address).toBe('10.20.1.12')
    expect(model.warningText).toBe('节点将立即重启，当前连接和运行中的任务会中断。')
    expect(model.verifyDigits).toHaveLength(6)
    expect(model.deadlineLabel).toBe('4:58 后自动拒绝')
    expect(model.approveLabel).toBe('验证并执行')
  })

  it('uses shutdown-specific copy while preserving failed status labels', () => {
    const model = buildRebootApprovalCardModel({
      key: 'shutdown_node',
      name: 'shutdown_node',
      title: '关闭节点',
      status: 'failed',
      statusLabel: '验证失败',
      args: {
        node: 'prod-node-drain-window-with-long-name',
        ip: 'fd00:10:20:30::12',
      },
      metadata: {},
    })

    expect(model.shell.status).toBe('failed')
    expect(model.statusLabel).toBe('验证失败')
    expect(model.title).toBe('关闭节点')
    expect(model.node).toBe('prod-node-drain-window-with-long-name')
    expect(model.address).toBe('fd00:10:20:30::12')
    expect(model.warningText).toBe('节点将立即关闭，当前连接和运行中的任务会中断。')
  })

  it('normalizes shutdown approval details with system-level verification', () => {
    const model = buildRebootApprovalCardModel({
      key: 'shutdown_node',
      name: 'shutdown_node',
      status: 'running',
      args: {
        node_uuid: 'prod-node-12',
      },
      resultRecord: {
        ip: '10.20.1.12',
      },
      metadata: {
        expires_in_seconds: 298,
      },
    })

    expect(model.mode).toBe('approval')
    expect(model.title).toBe('关闭节点')
    expect(model.shell.icon).toBe('mdi-power-off')
    expect(model.shell.riskLevel).toBe('system')
    expect(model.statusLabel).toBe('等待确认')
    expect(model.node).toBe('prod-node-12')
    expect(model.address).toBe('10.20.1.12')
    expect(model.warningText).toBe('节点将立即关闭，当前连接和运行中的任务会中断。')
    expect(model.deadlineLabel).toBe('4:58 后自动拒绝')
    expect(model.verifyDigits).toHaveLength(6)
  })

  it('renders completed reboot as a sent command result without approval controls', () => {
    const model = buildRebootApprovalCardModel({
      key: 'reboot_node',
      name: 'reboot_node',
      status: 'completed',
      statusLabel: '已发送',
      duration: '0.6s',
      args: {
        node_name: 'prod-node-12',
      },
      resultRecord: {
        ip: '10.20.1.12',
        audit_status: '已记录',
      },
    })

    expect(model.mode).toBe('sent')
    expect(model.title).toBe('重启命令已发送')
    expect(model.statusLabel).toBe('已发送')
    expect(model.shell.riskLevel).toBe('')
    expect(model.shell.statusTone).toBe('success')
    expect(model.shell.accentTone).toBe('')
    expect(model.shell.iconTone).toBe('success')
    expect(model.operationLabel).toBe('reboot')
    expect(model.auditLabel).toBe('已记录')
    expect(model.noticeText).toBe('节点连接将暂时中断。')
  })

  it('renders completed shutdown as a sent command result matching shutdown copy', () => {
    const model = buildRebootApprovalCardModel({
      key: 'shutdown_node',
      name: 'shutdown_node',
      status: 'completed',
      statusLabel: '已发送',
      duration: '0.6s',
      args: {
        node_name: 'prod-node-12',
      },
      resultRecord: {
        ip: '10.20.1.12',
        audit_status: '已记录',
      },
    })

    expect(model.mode).toBe('sent')
    expect(model.title).toBe('关机命令已发送')
    expect(model.statusLabel).toBe('已发送')
    expect(model.shell.tone).toBe('read')
    expect(model.shell.iconTone).toBe('success')
    expect(model.shell.accentTone).toBe('')
    expect(model.operationLabel).toBe('shutdown')
    expect(model.auditLabel).toBe('已记录')
    expect(model.noticeText).toBe('节点将停止服务并断开连接。')
  })
})
