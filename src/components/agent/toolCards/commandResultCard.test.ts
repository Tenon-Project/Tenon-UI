import { describe, expect, it } from 'vitest'
import { buildCommandResultCardModel } from './commandResultCard.ts'

describe('CommandResultToolCard model', () => {
  it('normalizes running command result reads into the query progress card', () => {
    const model = buildCommandResultCardModel({
      title: '获取命令结果',
      name: 'get_command_result',
      status: 'running',
      statusLabel: '调用中',
      duration: '0.5s',
      args: {
        task_uuid: 'cmd-8f42-0001-abcdef',
      },
      metadata: {
        progress: 67,
      },
      resultRecord: {
        output_lines: ['$ df -h', 'premature output'],
      },
    })

    expect(model.running).toBe(true)
    expect(model.shell.title).toBe('获取命令结果')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.riskLevel).toBe('')
    expect(model.requestRows).toEqual([
      { icon: 'mdi-clipboard-account-outline', label: '任务 UUID', value: 'cmd-8f42...' },
    ])
    expect(model.runningText).toBe('正在读取任务状态与输出...')
    expect(model.progress).toBe(67)
    expect(model.output).toBe('')
    expect(model.terminalLines).toHaveLength(1)
    expect(model.terminalLines[0].text).toBe('')
  })

  it('normalizes command result metadata and terminal output lines', () => {
    const model = buildCommandResultCardModel({
      title: '命令执行结果',
      name: 'get_command_result',
      status: 'completed',
      statusLabel: '已完成',
      duration: '3.6s',
      args: {
        task_uuid: 'cmd-8f42-0001-abcdef',
      },
      resultRecord: {
        group_name: '生产集群',
        success_count: 24,
        total_count: 24,
        output_lines: [
          '$ df -h',
          '/dev/sda1 120G 71G 43G 63% /',
          '',
          '$ docker ps',
          'nginx-web Up 14 days',
          'redis-cache Up 14 days',
        ],
      },
    })

    expect(model.shell.status).toBe('completed')
    expect(model.taskId).toBe('cmd-8f42-0001-abcdef')
    expect(model.taskPreview).toBe('cmd-8f42...')
    expect(model.target).toBe('生产集群')
    expect(model.successLabel).toBe('24 / 24 成功')
    expect(model.output).toContain('$ docker ps')
    expect(model.copyLabel).toBe('复制输出')
    expect(model.logLabel).toBe('查看完整日志')
  })

  it('combines stdout and stderr for failed command results', () => {
    const model = buildCommandResultCardModel({
      status: 'failed',
      statusLabel: '执行失败',
      args: {
        task_uuid: 'cmd-long-task-id-with-extra-content',
      },
      resultRecord: {
        target: '边缘节点',
        success_count: 2,
        total_count: 3,
        stdout: '$ systemctl status app',
        stderr: 'Unit app.service could not be found.',
        too_big: true,
      },
    })

    expect(model.shell.tone).toBe('failed')
    expect(model.successLabel).toBe('2 / 3 成功')
    expect(model.output).toContain('$ systemctl status app')
    expect(model.output).toContain('Unit app.service could not be found.')
    expect(model.tooBigLabel).toBe('输出已截断')
  })
})
