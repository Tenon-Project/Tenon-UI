import { describe, expect, it } from 'vitest'
import { buildCommandHistoryCardModel } from './commandHistoryCard.ts'

describe('CommandHistoryToolCard model', () => {
  it('normalizes running history queries into the design input panel', () => {
    const model = buildCommandHistoryCardModel({
      title: '列出命令历史',
      name: 'list_command_history',
      status: 'running',
      statusLabel: '调用中',
      duration: '0.5s',
      args: {
        group_name: '生产集群',
        limit: 20,
        permission: 'command.read',
      },
      metadata: {
        progress: 68,
      },
      resultRecord: {
        tasks: [{ task_uuid: 'cmd-hidden', shell: 'hidden' }],
      },
    })

    expect(model.running).toBe(true)
    expect(model.shell.title).toBe('列出命令历史')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.riskLevel).toBe('')
    expect(model.requestRows).toEqual([
      { icon: 'mdi-account-group-outline', label: '节点组', value: '生产集群' },
      { icon: 'mdi-format-list-numbered', label: '数量限制', value: '20' },
      { icon: 'mdi-shield-key-outline', label: '权限', value: 'command.read' },
    ])
    expect(model.progress).toBe(68)
    expect(model.runningText).toBe('正在查询历史任务...')
    expect(model.tasks).toHaveLength(0)
  })

  it('keeps command history rows compact for completed results', () => {
    const model = buildCommandHistoryCardModel({
      status: 'completed',
      resultRecord: {
        total: 2,
        tasks: [
          { task_uuid: 'cmd-8f42-0001-abcdef', group_name: '生产集群', shell: 'df -h && docker ps', status: 'running', timestamp: '2026-06-20 08:30:00' },
          { task_uuid: 'cmd-91aa-0002-abcdef', group_name: '测试集群', shell: 'systemctl restart app', status: 'completed', timestamp: '2026-06-20 08:10:00' },
        ],
      },
    })

    expect(model.shell.title).toBe('命令历史')
    expect(model.shell.riskLevel).toBe('')
    expect(model.shell.statusTone).toBe('success')
    expect(model.tasks).toHaveLength(2)
    expect(model.tasks[0]).toMatchObject({
      rawTaskUuid: 'cmd-8f42-0001-abcdef',
      taskUuid: 'cmd-8f42-0001...',
      time: '08:30',
      groupName: '生产集群',
      command: 'df -h && docker ps',
      status: '执行中',
      tone: 'running',
    })
    expect(model.tasks[1].rawTaskUuid).toBe('cmd-91aa-0002-abcdef')
    expect(model.footerText).toBe('共 2 条记录')
    expect('footerActionLabel' in model).toBe(false)
  })

  it('normalizes failed history reads into an error card', () => {
    const model = buildCommandHistoryCardModel({
      status: 'failed',
      error: '命令历史读取失败',
    })

    expect(model.failed).toBe(true)
    expect(model.shell.tone).toBe('failed')
    expect(model.errorTitle).toBe('命令历史读取失败')
    expect(model.footerText).toBe('命令历史读取失败')
  })
})
