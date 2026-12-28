import type { MessageLevel, PluginNoticePresentation } from '@/shared/api/message'

export type NoticeFamily = 'guard' | 'plugin' | 'alert' | 'announcement' | 'task' | 'system'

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
  noticePresentation?: PluginNoticePresentation
}

export interface NoticeFact {
  labelKey: string
  label?: string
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
  if (category === 'announcement' || templateKey === 'system.announcement') return 'announcement'
  if (category === 'cluster.task') return 'task'
  if (category === 'node.alert' || category === 'security'
    || /^system\.(?:tdengine|s3)_(?:degraded|recovered)$/.test(templateKey)) return 'alert'
  return 'system'
}

export function presentNotice(message: NoticeMessage, locale = 'zh-CN') {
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

  const formatted = message.noticePresentation
  // The server supplies only validated plain data for the persisted source.
  // On old servers or malformed data, continue to show the complete raw body.
  if (family === 'system' && message.source?.startsWith('plugin:') &&
      formatted && typeof formatted.body === 'string' &&
      typeof formatted.icon === 'string' && /^mdi-[a-z0-9-]{1,64}$/.test(formatted.icon) &&
      Array.isArray(formatted.facts) && formatted.facts.length > 0 && formatted.facts.length <= 8) {
    const mapped: NoticeFact[] = []
    for (const [index, fact] of formatted.facts.entries()) {
      if (!fact || typeof fact.value !== 'string' || !fact.labels
          || typeof fact.labels !== 'object' || Array.isArray(fact.labels)) return { family, title, body, facts }
      const keys = [locale, 'en', 'zh-CN']
      const label = keys.map(key => Object.hasOwn(fact.labels, key) ? fact.labels[key] : undefined)
        .find(value => typeof value === 'string' && value.length > 0)
      if (!label) return { family, title, body, facts }
      mapped.push({ labelKey: 'plugin-field-' + index, label, value: fact.value })
    }
    return { family: 'plugin' as const, title, body: formatted.body, facts: mapped, icon: formatted.icon }
  }

  return { family, title, body, facts }
}
