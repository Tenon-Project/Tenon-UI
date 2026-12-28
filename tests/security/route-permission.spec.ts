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
  test('unknown routes keep the full address across reloads', async ({ page }) => {
    const path = '/missing-page?tab=history#item'
    await page.goto(path)
    await expect(page.locator('.error-code')).toHaveText('404')
    await expect(page).toHaveURL(path)
    await page.reload()
    await expect(page.locator('.error-code')).toHaveText('404')
    await expect(page).toHaveURL(path)
  })

  test('retry checks installation status again at the original address', async ({ page }) => {
    await mockUnhandledApiFallback(page)
    let recovered = false
    await page.route('**/api/install/status**', route => route.fulfill({
      status: recovered ? 200 : 500,
      json: recovered ? { status: 1, installed: true, data: { installed: true } } : { status: 0 },
    }))
    const path = '/install?step=1#setup'
    await page.goto(path)
    await expect(page.locator('.error-code')).toHaveText('500')
    await expect(page).toHaveURL(path)
    recovered = true
    await page.locator('.error-content button').click()
    await expect(page).toHaveURL(/\/login/)
    await expect(page.locator('.error-code')).toHaveCount(0)
  })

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

    const target = '/admin/settings?tab=security#access'
    let unavailable = true
    await page.route('**/api/users/me**', route => unavailable
      ? route.fulfill({ status: 500, json: { status: 0 } })
      : route.fallback())
    await page.goto(target)
    await expect(page.locator('.error-code')).toHaveText('500')
    await expect(page).toHaveURL(target)
    unavailable = false
    await page.reload()
    await expect(page.locator('.error-code')).toHaveText('403')
    await expect(page).toHaveURL(target)
    await expect(page.locator('.setting-shell')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '保存', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '删除', exact: true })).toHaveCount(0)

    for (const path of ['/admin/settings', '/node_manager/playbooks', '/node_manager/drift', '/node_manager/cluster/maintenance', '/node_manager/node#node-e2e-1']) {
      await page.goto(path)
      const canonicalPath = path === '/node_manager/cluster/maintenance'
        ? '/node_manager/cluster/workspace/maintenance' : path
      await expect(page).toHaveURL(canonicalPath)
      await expect(page.getByText('403')).toBeVisible()
      await expect(page.getByRole('button', { name: '保存', exact: true })).toHaveCount(0)
      await expect(page.getByRole('button', { name: '删除', exact: true })).toHaveCount(0)
    }
  })
})
