import type { MessageLevel } from '@/shared/api/message'

export type NoticeFamily = 'guard' | 'training' | 'alert' | 'announcement' | 'task' | 'system'

export interface NoticeMessage {
  title?: string | null
  content?: string | null
  category?: string | null
  level?: MessageLevel | null
  source?: string | null
  templateKey?: string | null
  senderName?: string | null
  linkUrl?: string | null
  linkLabel?: string | null
  createTime?: string | null
  readAt?: string | null
  resolutionState?: 'open' | 'resolved'
  resolvedBy?: number | null
}

export interface NoticeFact {
  labelKey: string
  value: string
}

// Legacy events have only a rendered title/body, not the original variables.
// Recognize known producer text, never interpret arbitrary HTML or guess hidden fields.
const guardPrefixes: Record<string, { title: string; body: string }> = {
  'guard.requested': { title: '新的审批请求：', body: '你有一个待处理的审批：' },
  'guard.confirmation_required': { title: '需要确认操作：', body: '请确认操作：' },
  'guard.changes_requested': { title: '审批被驳回修订：', body: '审批被要求修订：' },
  'guard.withdrawn': { title: '审批已撤回：', body: '审批已撤回：' },
  'guard.cancelled': { title: '审批已取消：', body: '审批已取消：' },
  'guard.expired': { title: '操作确认已过期：', body: '操作确认已过期：' },
  'guard.invalidated': { title: '审批已失效：', body: '审批已失效：' },
  'guard.dispatched': { title: '审批开始执行：', body: '审批已通过并开始执行：' },
  'guard.executed': { title: '操作执行成功：', body: '操作执行成功：' },
  'guard.failed': { title: '操作执行失败：', body: '操作执行失败：' },
  'guard.nudged': { title: '审批催办：', body: '有一条审批等待你处理：' },
  'guard.commented': { title: '审批新增评论：', body: '审批新增评论：' },
  'guard.transferred': { title: '审批已转交：', body: '审批已转交给你：' },
  'guard.cosigned': { title: '审批加签：', body: '你被加签为审批人：' },
  'guard.degraded': { title: '审批发生降级：', body: '审批发生降级：' },
  'guard.break_glass': { title: '紧急审批：', body: '发生紧急审批：' },
  'guard.errored': { title: '审批后端异常：', body: '审批后端不可用：' },
}

export function resolveNoticeFamily(message: NoticeMessage): NoticeFamily {
  const category = message.category || ''
  const source = message.source || ''
  const templateKey = message.templateKey || ''
  if (category === 'guard' || source === 'guard' || templateKey.startsWith('guard.')) return 'guard'
  if ([category, source, templateKey].some(value => /^(?:plugin:)?training(?:-|\.|$)/.test(value))) return 'training'
  if (category === 'announcement' || templateKey === 'system.announcement') return 'announcement'
  if (category === 'cluster.task') return 'task'
  if (category === 'node.alert' || category === 'security'
    || /^system\.(?:tdengine|s3)_(?:degraded|recovered)$/.test(templateKey)) return 'alert'
  return 'system'
}

export function presentNotice(message: NoticeMessage) {
  const family = resolveNoticeFamily(message)
  const body = typeof message.content === 'string' ? message.content : ''
  const title = typeof message.title === 'string' ? message.title : ''
  const facts: NoticeFact[] = []

  if (family === 'guard') {
    const key = message.templateKey || ''
    const prefix = Object.prototype.hasOwnProperty.call(guardPrefixes, key) ? guardPrefixes[key] : undefined
    // The template key and both fixed prefixes must agree; an overridden
    // or localized body remains intact rather than being lossy-parsed.
    if (prefix && title.startsWith(prefix.title) && body.startsWith(prefix.body)) {
      const subject = title.slice(prefix.title.length)
      const summary = body.slice(prefix.body.length)
      if (subject.trim() && summary.trim()) {
        facts.push({ labelKey: 'messages.notice.operation', value: subject })
        if (summary !== subject) facts.push({ labelKey: 'messages.notice.details', value: summary })
        return { family, title: prefix.title.slice(0, -1), body: '', facts }
      }
    }
  }

  if (family === 'training') {
    const match = /^训练任务 ([^\r\n]+?)（UUID：([a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})）([\s\S]*)$/i.exec(body)
    if (match) {
      facts.push({ labelKey: 'messages.notice.trainingTask', value: match[1] })
      facts.push({ labelKey: 'messages.notice.taskId', value: match[2] })
      const rest = match[3]
      const settlement = /^已结算，实际消耗 ([-+]?\d+(?:\.\d+)?|\?) GPU·小时，退还 ([-+]?\d+(?:\.\d+)?|\?) GPU·小时。$/.exec(rest)
      if (title === '训练任务已结算' && settlement) {
        facts.push({ labelKey: 'messages.notice.actualUsage', value: settlement[1] + ' GPU·小时' })
        facts.push({ labelKey: 'messages.notice.refund', value: settlement[2] + ' GPU·小时' })
        return { family, title, body: '', facts }
      }
      return { family, title, body: rest, facts }
    }
  }

  return { family, title, body, facts }
}
