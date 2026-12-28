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

  it('renders validated plugin data with locale labels and preserves raw fallback', () => {
    const message = {
      source: 'plugin:example', title: 'Report', content: 'Raw original',
      noticePresentation: {
        icon: 'mdi-creation-outline', body: '',
        facts: [{ labels: { en: 'Job identifier', 'zh-CN': '编号' }, value: '123' }],
      },
    }
    expect(presentNotice(message, 'en')).toEqual({
      family: 'plugin', title: 'Report', body: '', icon: 'mdi-creation-outline',
      facts: [{ labelKey: 'plugin-field-0', label: 'Job identifier', value: '123' }],
    })
    expect(presentNotice(message, 'zh-CN').facts[0].label).toBe('编号')
    expect(presentNotice({ ...message, source: 'admin' }).body).toBe('Raw original')
    expect(presentNotice({ ...message, noticePresentation: undefined }).body).toBe('Raw original')
    expect(presentNotice({ ...message, noticePresentation: { ...message.noticePresentation, icon: 'https://bad' } }).body).toBe('Raw original')
  })

  it('classifies alert, task, announcement and generic notices', () => {
    expect(resolveNoticeFamily({ templateKey: 'system.s3_degraded' })).toBe('alert')
    expect(resolveNoticeFamily({ category: 'cluster.task' })).toBe('task')
    expect(resolveNoticeFamily({ category: 'announcement' })).toBe('announcement')
    expect(resolveNoticeFamily({ category: 'new.plugin' })).toBe('system')
  })
})
