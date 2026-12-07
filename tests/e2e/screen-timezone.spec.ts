import { expect, test, type Page } from '@playwright/test'
import { TEST_PUBLIC_KEY_BUNDLE } from './support/auth'

test.use({ locale: 'zh-CN', timezoneId: 'America/New_York' })

const user = {
  id: 17,
  userName: 'timezone-admin',
  realName: 'Timezone Admin',
  email: 'timezone-admin@example.test',
  enable2FA: false,
  isNewUser: false,
  permissions: ['screen.read'],
}

const apiData = (data: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status: 1, data }),
})

const apiJson = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
})

async function mockScreenPageApis(page: Page): Promise<void> {
  await page.route('**/*', route => {
    if (!new URL(route.request().url()).pathname.startsWith('/api/')) {
      return route.continue()
    }
    return route.fulfill(apiData({}))
  })
  await page.route('**/api/install/status**', route => route.fulfill(apiJson({
    status: 1,
    installed: true,
    data: { installed: true },
  })))
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiData({
    init: true,
    installed: true,
    webSite_name: 'Tenon',
    forceTwoFactorBind: false,
    email_configured: true,
  })))
  await page.route('**/api/auth/public-key**', route => route.fulfill(apiData(TEST_PUBLIC_KEY_BUNDLE)))
  await page.route('**/api/auth/login**', route => route.fulfill(apiData({
    access: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0aW1lem9uZS1hZG1pbiJ9.signature',
    refresh: 'eyJhbGciOiJIUzI1NiJ9.eyJ0eXAiOiJyZWZyZXNoIn0.signature',
    user,
  })))
  await page.route('**/api/auth/status**', route => route.fulfill(apiData({
    authenticated: true,
    user_id: user.id,
  })))
  await page.route('**/api/users/me**', route => route.fulfill(apiData(user)))
  await page.route('**/api/screen/data**', route => route.fulfill(apiData({
    top: { total_count: 1 },
    body: {},
    time: '2026-07-14T00:00:00Z',
    recent_events: [],
    recent_audit: [],
  })))
  await page.route('**/api/screen/config**', route => route.fulfill(apiData({
    layout: {
      version: 2,
      columns: 24,
      rows: 18,
      modules: [],
    },
  })))
  await page.route('**/api/screen/hooks**', route => route.fulfill(apiData({
    panels: { hidden: [], replaced: {}, added: [] },
    stats: { hidden: [], added: [] },
  })))
  await page.route('**/api/auth/ws-ticket**', route => route.fulfill(apiData({ ticket: 'screen-ticket', expires: 30 })))
  await page.route('**/api/screen/stream**', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: '',
  }))
}

test('大屏将 UTC 快照时间显示为浏览器本地时间', async ({ page }) => {
  await mockScreenPageApis(page)

  await page.goto('/login?redirect=%2Fscreen')
  await page.locator('#login-account').fill('timezone-admin')
  await page.locator('#login-password').fill('password-for-browser-test')
  await page.locator('.login-submit').click()

  await expect(page).toHaveURL(/\/screen$/)
  await expect(page.locator('.tech-time')).toContainText(/2026.*07.*13.*20.*00/)
})
