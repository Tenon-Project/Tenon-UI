import { expect, test, type Page } from '@playwright/test'

const uuid = '12345678-1234-1234-1234-123456789abc'
const base = {
  senderName: '', linkLabel: '', correlationKey: '', resolutionState: 'open', resolvedAt: null,
  resolvedBy: null, createTime: '2026-06-01T12:00:00Z', read: false, readAt: null, starred: false,
}
const guard = {
  ...base, id: 1, title: '操作执行成功：build 示例工作区镜像', content: '操作执行成功：构建工作区环境 · sample（仅构建，不应用）',
  category: 'guard', source: 'guard', level: 'success', templateKey: 'guard.executed',
  linkUrl: '/message?id=2', linkLabel: '查看详情',
}
const examplePlugin = {
  ...base, id: 2, title: '示例任务已结算', content: '示例任务（UUID：' + uuid + '）已结算，实际消耗 1.5 小时。',
  category: 'plugin', source: 'plugin:example', level: 'info', templateKey: '', linkUrl: '',
  noticePresentation: { icon: 'mdi-creation-outline', body: '', facts: [
    { labels: { 'zh-CN': '任务 UUID', en: 'Job UUID' }, value: uuid },
    { labels: { 'zh-CN': '实际消耗', en: 'Actual usage' }, value: '1.5 小时' },
  ] },
}
const legacy = {
  ...base, id: 3, title: '旧消息和长文本', content: '<script>bad()</script>\n' + 'A'.repeat(180),
  category: 'system', source: 'system', level: 'warning', templateKey: '', linkUrl: '//bad.example.test',
}
const messages = [guard, examplePlugin, legacy]
const template = {
  key: 'guard.executed', ownerType: 'module', ownerId: 'guard', category: 'guard', level: 'success',
  name: '操作执行成功', nameKey: '', description: '', descriptionKey: '',
  titleTemplate: '操作执行成功：{headline}', contentTemplate: '操作执行成功：{summary}', linkLabelTemplate: '查看审批',
  enabled: true, channels: ['site'], variables: [
    { name: 'headline', example: '模板预览示例' }, { name: 'summary', example: '预览中仅使用示例数据' },
  ], channelTemplates: {}, isCustom: false, hasOverride: false,
}
const data = (payload: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 1, data: payload }) })
const categories = [
  { id: 'guard', label: '审批与确认', icon: 'mdi-shield-check-outline', color: 'warning', allowAdminCompose: false },
  { id: 'plugin', label: '插件通知', icon: 'mdi-puzzle-outline', color: 'primary', allowAdminCompose: false },
  { id: 'system', label: '系统通知', icon: 'mdi-bell-outline', color: 'primary', allowAdminCompose: true },
  { id: 'announcement', label: '系统公告', icon: 'mdi-bullhorn-outline', color: 'info', allowAdminCompose: true },
]

async function setup(page: Page) {
  page.on("pageerror", error => console.error("BROWSER ERROR:", error.message))
  page.on("console", entry => { if (entry.type() === "error") console.error("CONSOLE:", entry.text()) })
  page.on("response", response => { if(response.status() >= 400) console.error("HTTP:", response.status(), response.url()) })
  let previewRequests = 0
  let sentRequests = 0
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (!path.startsWith("/api/")) return route.continue()
    if (path === '/api/install/status') return route.fulfill(data({ installed: true }))
    if (path === '/api/auth/status') return route.fulfill(data({ authenticated: true, user_id: 42 }))
    if (path === '/api/users/me') return route.fulfill(data({ id: 42, userName: 'fixture', realName: 'Fixture', permissions: ['setting.manage'], enable2FA: false, isNewUser: false }))
    if (path === '/api/settings/server-config') return route.fulfill(data({ init: true, installed: true, webSite_name: 'Tenon' }))
    if (path === '/api/messages/unread') return route.fulfill(data(3))
    if (path === '/api/messages/meta') return route.fulfill(data({ categories, channels: [{ title: '站内信', value: 'site', enabled: true, configured: true }], levels: [], phoneBindingEnabled: false, canSend: true, canManageTemplates: true }))
    if (path === '/api/messages/' || path === '/api/messages') return route.fulfill(data({ list: messages, total: 3, unread: 3, maxPage: 1, starred: 0, read: 0, categoryUnread: {} }))
    if (/^\/api\/messages\/\d+$/.test(path)) return route.fulfill(data(messages.find(item => item.id === Number(path.split('/').pop()))))
    if (path === '/api/messages/templates') return route.fulfill(data({ list: [template] }))
    if (path === '/api/messages/templates/preview') {
      previewRequests++
      const request = route.request().postDataJSON()
      expect(request.channelId).toBe('site')
      expect(request.variables.headline).toBe('模板预览示例')
      const render = (s: string) => s.replace(/\{(\w+)\}/g, (_, key) => request.variables[key] || '')
      return route.fulfill(data({ title: render(request.titleTemplate), content: render(request.contentTemplate), html: '', templateParams: {} }))
    }
    if (path === '/api/messages/recipients') return route.fulfill(data({ users: [], groups: [] }))
    if (path === '/api/messages/send') { sentRequests++; return route.fulfill(data({ deliveredCount: 1 })) }
    return route.fulfill(data([]))
  })
  await page.goto('/login')
  await page.evaluate(() => {
    const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.signature'
    localStorage.setItem('tenon-locale', 'zh-CN')
    localStorage.setItem('authStorageMode', 'session')
    localStorage.setItem('tenon-theme', 'system')
    sessionStorage.setItem('accessToken', token)
    sessionStorage.setItem('loginStatus', 'true')
    localStorage.setItem('accessToken', token)
    localStorage.setItem('loginStatus', 'true')
  })
  await page.goto('/message?id=1')
  return { previewRequests: () => previewRequests, sentRequests: () => sentRequests }
}

test.setTimeout(60_000)

test('desktop notification letter data, actual router CTA, legacy safe text, theme', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.emulateMedia({ colorScheme: 'light' })
  await setup(page)
  const notice = page.getByTestId('message-notice')
  await expect(notice.getByRole('heading', { name: '操作执行成功', exact: true })).toBeVisible()
  await expect(notice).toContainText('build 示例工作区镜像')
  await expect(notice).toContainText('构建工作区环境 · sample（仅构建，不应用）')
  expect((await notice.boundingBox())!.width).toBeLessThanOrEqual(680)
  await page.screenshot({ path: testInfo.outputPath('notice-desktop.png'), animations: 'disabled' })
  await notice.getByTestId('message-notice-action').click()
  await expect(notice).toContainText(uuid)
  await expect(notice).toContainText('实际消耗')
  await expect(notice).toContainText('1.5 小时')
  await page.screenshot({ path: testInfo.outputPath('notice-plugin.png'), animations: 'disabled' })
  await page.getByRole('button').filter({ hasText: '旧消息和长文本' }).first().click()
  await expect(notice).toContainText('<script>bad()</script>')
  expect(await notice.locator('.notice-body script').count()).toBe(0)
  await expect(notice.getByTestId('message-notice-action')).toHaveCount(0)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('.v-application')).toHaveClass(/v-theme--dark/)
  await page.screenshot({ path: testInfo.outputPath('notice-dark-legacy.png'), animations: 'disabled' })
})

test('mobile notification does not overflow; keyboard back and live preview', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark' })
  const calls = await setup(page)
  const notice = page.getByTestId('message-notice')
  await expect(notice).toBeVisible()
  const box = (await notice.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  await page.screenshot({ path: testInfo.outputPath('notice-mobile.png'), animations: 'disabled' })
  await page.getByRole('button', { name: '返回列表' }).focus()
  await page.keyboard.press('Enter')
  await expect(notice).not.toBeVisible()
  await page.getByText('模板管理', { exact: true }).click()
  await expect(notice).toContainText('模板预览示例')
  await expect(notice).toContainText('预览中仅使用示例数据')
  expect(calls.previewRequests()).toBeGreaterThan(0)
  await page.getByLabel('标题 / 主题模板').fill('审核：{headline}')
  await expect(notice).toContainText('审核：模板预览示例')
  await notice.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('notice-template-mobile.png'), animations: 'disabled' })
  await page.getByText('收件箱', { exact: true }).click()
  await page.getByRole('button', { name: '发送消息' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('标题').fill('系统更新示例')
  await dialog.getByLabel('消息正文').fill('明晚例行维护。')
  await expect(dialog.getByTestId('message-notice')).toContainText('系统更新示例')
  await expect(dialog.getByTestId('message-notice')).toContainText('明晚例行维护。')
  expect(calls.sentRequests()).toBe(0)
  await dialog.getByTestId('message-notice').scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('notice-compose-preview-mobile.png'), animations: 'disabled' })
})
