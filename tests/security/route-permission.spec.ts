import { test, expect, type Page } from '@playwright/test'

const LIMITED_ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJsaW1pdGVkIn0.signature'

async function seedLimitedAuth(page: Page) {
  await page.goto('/login')
  await page.evaluate(({ token }) => {
    localStorage.setItem('authStorageMode', 'session')
    sessionStorage.setItem('accessToken', token)
    sessionStorage.setItem('loginStatus', 'true')
    localStorage.setItem('accessToken', token)
    localStorage.setItem('loginStatus', 'true')
  }, { token: LIMITED_ACCESS_TOKEN })
}

async function mockUnhandledApiFallback(page: Page) {
  await page.route('**/api/**', route => {
    if (!new URL(route.request().url()).pathname.startsWith('/api/')) {
      return route.continue()
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 1, data: [] }),
    })
  })
}

test.describe('Route permissions', () => {
  test('unauthenticated user redirects to login', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/login/)
  })

  test('user without permission cannot access protected pages', async ({ page }) => {
    await mockUnhandledApiFallback(page)
    await page.route('**/api/install/status**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 1, installed: true, data: { installed: true } }),
    }))
    await page.route('**/api/auth/status**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 1, data: { authenticated: true, user_id: 10 } }),
    }))
    await page.route('**/api/users/me**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          id: 10,
          userName: 'limited',
          realName: 'Limited User',
          email: 'limited@example.test',
          enable2FA: true,
          permissions: [],
          isNewUser: false,
        },
      }),
    }))
    await page.route('**/api/settings/server-config**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 1,
        data: {
          init: true,
          installed: true,
          webSite_name: 'Tenon',
          forceTwoFactorBind: false,
          email_configured: true,
        },
      }),
    }))
    await seedLimitedAuth(page)

    for (const path of ['/admin/settings', '/node_manager/playbooks', '/node_manager/drift', '/node_manager/cluster/maintenance', '/node_manager/node#node-e2e-1']) {
      await page.goto(path)
      await expect(page).toHaveURL(/\/error\/403/)
      await expect(page.getByText('403')).toBeVisible()
    }
  })
})
