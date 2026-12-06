import { describe, expect, it } from 'vitest'

import { buildTaskToolCardModel } from '@/views/agent/components/tools/taskToolCard.ts'

describe('TaskToolCard model', () => {
  it('normalizes a running background diagnostic task', () => {
    const model = buildTaskToolCardModel({
      title: '后台诊断任务',
      name: 'task',
      icon: 'mdi-source-branch',
      status: 'running',
      statusLabel: '执行中',
      duration: '18s',
      args: {
        description: '分析 prod-node-07 磁盘使用率异常',
        subagent_type: 'diagnose',
        background: true,
      },
      resultRecord: {
        task_id: 'task-a71c9d0e2f',
        status: 'running',
        progress: 62,
        current_step: '分析日志',
        steps: [
          { title: '采集指标', status: 'completed' },
          { title: '分析日志', status: 'running' },
          { title: '生成建议', status: 'pending' },
        ],
      },
    })

    expect(model.shell.title).toBe('后台诊断任务')
    expect(model.shell.name).toBe('task')
    expect(model.shell.status).toBe('running')
    expect(model.shell.statusLabel).toBe('agent.workspace.toolStatus.running')
    expect(model.agentType).toBe('diagnose')
    expect(model.description).toBe('分析 prod-node-07 磁盘使用率异常')
    expect(model.progress).toBe(62)
    expect(model.progressText).toBe('62%')
    expect(model.taskId).toBe('task-a71c...')
    expect(model.runtime).toBe('18s')
    expect(model.steps.map((step) => step.label)).toEqual([
      'agent.workspace.toolStatus.completed',
      'agent.workspace.toolStatus.running',
      'agent.workspace.toolStatus.idle',
    ])
    expect(model.primaryAction).toBe('查看任务详情')
    expect(model.dangerAction).toBe('停止任务')
  })

  it('falls back to generated steps and failure labels', () => {
    const model = buildTaskToolCardModel({
      name: 'task',
      status: 'failed',
      duration: '42s',
      args: {
        prompt: '排查节点异常',
        subagent_type: 'monitor',
      },
      resultRecord: {
        task_id: 'background-task-with-long-id',
        state: 'failed',
        message: '后台任务失败',
        progress: 1,
      },
    })

    expect(model.shell.status).toBe('failed')
    expect(model.shell.statusLabel).toBe('agent.workspace.toolStatus.failed')
    expect(model.description).toBe('排查节点异常')
    expect(model.agentType).toBe('monitor')
    expect(model.progress).toBe(100)
    expect(model.steps.at(-1)?.status).toBe('failed')
    expect(model.steps.at(-1)?.label).toBe('agent.workspace.toolStatus.failed')
    expect(model.taskId).toBe('background...')
  })
})
