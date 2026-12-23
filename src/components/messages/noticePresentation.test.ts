import { describe, expect, it } from 'vitest'
import { presentNotice, resolveNoticeFamily } from './noticePresentation'

describe('站内信模板呈现', () => {
  it('从已知审批模板生成状态主标题与真实操作详情，避免重复状态文本', () => {
    const detail = presentNotice({
      category: 'guard', source: 'guard', templateKey: 'guard.executed',
      title: '操作执行成功：build 示例镜像', content: '操作执行成功：构建环境 · 示例（不应用）',
    })
    expect(detail).toEqual({
      family: 'guard', title: '操作执行成功', body: '',
      facts: [
        { labelKey: 'messages.notice.operation', value: 'build 示例镜像' },
        { labelKey: 'messages.notice.details', value: '构建环境 · 示例（不应用）' },
      ],
    })
  })

  it('对覆写、缺字段和历史消息保留真实原文', () => {
    const body = '<img onerror="alert(1)">\n用户自定义正文'
    expect(presentNotice({ category: 'guard', templateKey: 'guard.executed', title: '自定义标题', content: body }))
      .toEqual({ family: 'guard', title: '自定义标题', body, facts: [] })
    expect(presentNotice({ title: null, content: null })).toEqual({ family: 'system', title: '', body: '', facts: [] })
  })

  it('旧版真实训练通知显示任务与 UUID，保留结算原文', () => {
    const id = '12345678-1234-1234-1234-123456789abc'
    const body = '已结算，实际消耗 1.5 GPU·小时，退还 2 GPU·小时。'
    expect(presentNotice({
      category: 'plugin', source: 'plugin:training-core',
      title: '训练任务已结算', content: '训练任务 train.py（UUID：' + id + '）' + body,
    })).toEqual({
      family: 'training', title: '训练任务已结算', body: '',
      facts: [
        { labelKey: 'messages.notice.trainingTask', value: 'train.py' },
        { labelKey: 'messages.notice.taskId', value: id },
        { labelKey: 'messages.notice.actualUsage', value: '1.5 GPU·小时' },
        { labelKey: 'messages.notice.refund', value: '2 GPU·小时' },
      ],
    })
  })

  it('unknown UUID/style and arbitrary plugin content are never parsed', () => {
    const content = '训练任务 demo（UUID：不合法）已完成。'
    expect(presentNotice({ source: 'plugin:training-core', content }).body).toBe(content)
    expect(presentNotice({ source: 'plugin:other', content }).facts).toEqual([])
  })

  it('classifies alert, task, announcement and generic notices', () => {
    expect(resolveNoticeFamily({ templateKey: 'system.s3_degraded' })).toBe('alert')
    expect(resolveNoticeFamily({ category: 'cluster.task' })).toBe('task')
    expect(resolveNoticeFamily({ category: 'announcement' })).toBe('announcement')
    expect(resolveNoticeFamily({ category: 'new.plugin' })).toBe('system')
  })
})
