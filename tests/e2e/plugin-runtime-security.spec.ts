import { expect, type Page, test } from '@playwright/test'

const ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwbHVnaW4tc2VjdXJpdHkifQ.signature'

function apiJson(data: unknown, status = 200) {
  return {
    status,
    contentType: 'application/json',
    body: JSON.stringify(data),
  }
}

function apiData(data: unknown, status = 200) {
  return apiJson({ status: 1, data }, status)
}

async function mockUnhandledApiFallback(page: Page) {
  await page.route('**/api/**', route => {
    const pathname = new URL(route.request().url()).pathname
    if (!pathname.startsWith('/api/')) return route.continue()
    return route.fulfill(apiData([]))
  })
}

async function seedAuthStorage(page: Page) {
  await page.goto('/login')
  await page.evaluate(({ token }) => {
    localStorage.setItem('tenon-locale', 'zh-CN')
    localStorage.setItem('authStorageMode', 'session')
    sessionStorage.setItem('accessToken', token)
    sessionStorage.setItem('loginStatus', 'true')
    localStorage.setItem('accessToken', token)
    localStorage.setItem('loginStatus', 'true')
  }, { token: ACCESS_TOKEN })
}

async function mockAuthenticatedShell(page: Page, usersMeCounter: { count: number }) {
  await page.route('**/api/install/status**', route => route.fulfill(apiJson({
    status: 1,
    installed: true,
    data: { installed: true },
  })))
  await page.route('**/api/auth/status**', route => route.fulfill(apiJson({
    status: 1,
    data: { authenticated: true, user_id: 42 },
  })))
  await page.route('**/api/users/me**', route => {
    usersMeCounter.count += 1
    return route.fulfill(apiJson({
      status: 1,
      data: {
        id: 42,
        userName: 'plugin-security',
        realName: 'Plugin Security',
        email: 'plugin-security@example.test',
        enable2FA: true,
        isNewUser: false,
        permissions: ['managePlugins'],
      },
    }))
  })
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiJson({
    status: 1,
    data: {
      init: true,
      installed: true,
      webSite_name: 'Tenon',
      forceTwoFactorBind: false,
      email_configured: true,
    },
  })))
  await page.route('**/api/plugins/components**', route => route.fulfill(apiData([])))
  await page.route('**/api/plugins/slots/**', route => route.fulfill(apiData([])))
}

async function mockPluginRuntime(page: Page) {
  await page.route('**/api/plugins/e2e-guard/frontend**', route => route.fulfill(apiData([
    {
      component_type: 'page',
      component_name: 'GuardPage',
      plugin_name: 'E2E Guard',
      plugin_id: 'e2e-guard',
      entry_file: 'GuardPage.vue',
      route_path: '/plugins/e2e-guard/page',
      frontend_dependencies: ['vue', 'axios'],
    },
  ])))
  await page.route('**/api/plugins/e2e-guard/static/i18n/**', route => route.fulfill(apiJson({})))
  await page.route('**/api/plugins/e2e-guard/static/GuardPage.vue**', route => route.fulfill({
    status: 200,
    contentType: 'text/plain',
    body: `
<template>
  <main>
    <button type="button" @click="probeHostApi">Probe Host API</button>
    <p data-testid="plugin-http-result">{{ result }}</p>
  </main>
</template>

<script setup>
import axios from 'axios'
import { ref } from 'vue'

const result = ref('idle')

async function probeHostApi() {
  try {
    await axios.get('/api/users/me')
    result.value = 'unexpected-host-call'
  } catch (error) {
    result.value = error && error.code ? error.code : String(error)
  }
}
</script>
`,
  }))
}

test.describe('插件运行时 HTTP 安全边界', () => {
  test('插件页面不能通过作用域 axios 直连宿主 API', async ({ page }) => {
    const usersMeCounter = { count: 0 }
    await mockUnhandledApiFallback(page)
    await mockAuthenticatedShell(page, usersMeCounter)
    await mockPluginRuntime(page)
    await seedAuthStorage(page)

    await page.goto('/plugins/e2e-guard/page')
    await expect(page.getByRole('button', { name: 'Probe Host API' })).toBeVisible()

    const authBootstrapCalls = usersMeCounter.count
    await page.getByRole('button', { name: 'Probe Host API' }).click()

    await expect(page.getByTestId('plugin-http-result')).toHaveText('PLUGIN_HTTP_HOST_API_DENIED')
    expect(usersMeCounter.count).toBe(authBootstrapCalls)
  })
})
