import { describe, expect, it } from 'vitest'
import { buildApprovalCommandCardModel } from './approvalCommandCard.ts'

describe('ApprovalCommandToolCard model', () => {
  it('normalizes submitted command tasks into the result card model', () => {
    const model = buildApprovalCommandCardModel({
      title: '命令任务已创建',
      name: 'execute_command',
      status: 'completed',
      statusLabel: '已提交',
      duration: '0.6s',
      args: {
        group_name: '生产集群',
        shell: 'df -h && docker ps',
      },
      resultRecord: {
        task_uuid: 'cmd-8f42c9d1',
        task_status: 'running',
        command: 'df -h && docker ps',
        progress: 58,
      },
    })

    expect(model.mode).toBe('submitted')
    expect(model.shell.title).toBe('命令任务已创建')
    expect(model.shell.status).toBe('completed')
    expect(model.shell.statusLabel).toBe('已提交')
    expect(model.shell.statusTone).toBe('success')
    expect(model.shell.riskLevel).toBe('')
    expect(model.target).toBe('生产集群')
    expect(model.taskUuid).toBe('cmd-8f42...')
    expect(model.taskStatusLabel).toBe('执行中')
    expect(model.commandPreview).toBe('df -h && docker ps')
    expect(model.progress).toBe(58)
    expect(model.resultActionLabel).toBe('查看执行结果')
  })

  it('normalizes execute_command approval details from tool args and metadata', () => {
    const model = buildApprovalCommandCardModel({
      status: 'running',
      statusLabel: '执行中',
      riskLevel: 'write',
      duration: '0.96s',
      args: {
        group_name: '生产集群',
        group_id: 5,
        shell: 'df -h && docker ps',
        base_path: '/srv/apps',
      },
      metadata: {
        display: {
          protocol: 'MVP-2 · Node WebSocket',
        },
      },
    })

    expect(model.shellStatus).toBe('waiting_approval')
    expect(model.statusLabel).toBe('等待审批')
    expect(model.target).toBe('生产集群')
    expect(model.command).toBe('df -h && docker ps')
    expect(model.basePath).toBe('/srv/apps')
    expect(model.riskLabel).toBe('写入')
    expect(model.protocolLabel).toBe('MVP-2 · Node WebSocket')
  })

  it('keeps long command content available while exposing a compact preview', () => {
    const longCommand = Array.from({ length: 12 }, (_, index) => `echo line-${index}`).join(' && ')
    const model = buildApprovalCommandCardModel({
      status: 'waiting_approval',
      riskLevel: 'danger',
      args: {
        target: 'node-12',
        command: longCommand,
      },
      metadata: {},
    })

    expect(model.command).toBe(longCommand)
    expect(model.commandPreview.length).toBeLessThan(longCommand.length)
    expect(model.commandPreview.endsWith('...')).toBe(true)
    expect(model.riskLabel).toBe('高风险')
  })
})
