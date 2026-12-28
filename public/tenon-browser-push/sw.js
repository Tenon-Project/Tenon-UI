/* 独立推送注册域，无 fetch 处理器，不拦截应用请求、无后台认证令牌。 */
const messages = {
  zh: '您有一条新消息，点击查看消息中心。',
  'zh-tw': '您有一則新訊息，點擊查看訊息中心。',
  ja: '新しいメッセージがあります。クリックしてメッセージセンターを開きます。',
  en: 'You have a new message. Open the message center to view it.',
}
function notificationBody() {
  const language = (self.navigator.language || 'en').toLowerCase()
  if (language.startsWith('zh-tw') || language.startsWith('zh-hk') || language.startsWith('zh-hant')) return messages['zh-tw']
  if (language.startsWith('zh')) return messages.zh
  if (language.startsWith('ja')) return messages.ja
  return messages.en
}
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('push', event => {
  let id = ''
  let title = 'Tenon'
  let body = notificationBody()
  const text = (value, limit) => typeof value === 'string' && [...value].length <= limit
    ? value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').trim() : ''
  try {
    const data = event.data?.json()
    if ((data?.version === 1 || data?.version === 2) && typeof data.messageId === 'string' && /^\d{1,20}$/.test(data.messageId)) {
      id = data.messageId
      // Version 1 and malformed payloads stay generic. Version 2 is emitted
      // only for the matching subscription with message preview enabled.
      if (data.version === 2) {
        title = text(data.title, 100) || title
        body = text(data.body, 360) || body
      }
    }
  } catch { /* Invalid payloads use the privacy-preserving generic notification. */ }
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/favicon.ico',
    tag: id ? 'tenon-message-' + id : 'tenon-message',
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const target = new URL('/message', self.location.origin).href
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = clients.find(client => client.url === target)
    if (existing) {
      await existing.focus()
      return
    }
    // 固定站内路由，不使用推送消息中携带的 URL。
    await self.clients.openWindow(target)
  })())
})
