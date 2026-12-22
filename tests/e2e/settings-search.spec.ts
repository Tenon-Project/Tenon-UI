import { expect, type Page, test } from '@playwright/test'

/**
 * 系统设置侧栏搜索的浏览器回归。
 *
 * 现状要求：搜索必须像 macOS 系统设置一样检索设置项（字段标签与说明），
 * 不只匹配顶层分区标题；点击结果后跳到所属分区并定位高亮对应设置项。
 */

function buildAccessToken(): string {
  const encode = (value: unknown): string =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: 'settings-search-e2e' })}.signature`
}

const ACCESS_TOKEN = buildAccessToken()

function apiJson(payload: unknown): { status: number; contentType: string; body: string } {
  return { status: 200, contentType: 'application/json', body: JSON.stringify(payload) }
}

function apiData(data: unknown): { status: number; contentType: string; body: string } {
  return apiJson({ status: 1, data })
}

const schemaPayload = {
  navigation: [
    {
      key: 'login_security',
      title: '登录与安全',
      title_key: '',
      order: 10,
      sections: [{ key: 'security', title: '账户保护', title_key: '' }],
    },
    {
      key: 'node_ops',
      title: '节点与观测',
      title_key: '',
      order: 20,
      sections: [{ key: 'disk_management', title: '磁盘管理', title_key: '' }],
    },
  ],
  sections: {
    security: {
      login_error_count: {
        data_type: 'int',
        value: 5,
        ui: { label: '登录失败上限', hint: '连续失败达到该次数后锁定账户', order: 10 },
      },
      password_level: {
        data_type: 'str',
        value: 'medium',
        ui: { label: '密码强度等级', hint: '用户密码需要满足的复杂度要求', order: 20 },
      },
    },
    disk_management: {
      enable_read: {
        data_type: 'bool',
        value: true,
        ui: { label: '启用磁盘信息采集', hint: '采集设备清单、健康状态、温度与寿命', component: 'switch', order: 10 },
      },
    },
  },
}

async function mockApis(page: Page): Promise<void> {
  await page.route('**/api/**', route => {
    const pathname = new URL(route.request().url()).pathname
    if (!pathname.startsWith('/api/')) return route.continue()
    return route.fulfill(apiData([]))
  })
  await page.route('**/api/install/status**', route => route.fulfill(apiJson({ status: 1, installed: true, data: { installed: true } })))
  await page.route('**/api/auth/status**', route => route.fulfill(apiJson({ status: 1, data: { authenticated: true, user_id: 42 } })))
  await page.route('**/api/users/me**', route => route.fulfill(apiJson({
    data: {
      id: 42,
      userName: 'settings-search-e2e',
      realName: 'Settings Search E2E',
      email: 'settings-search-e2e@example.test',
      enable2FA: false,
      isNewUser: false,
      permissions: ['setting.manage'],
    },
  })))
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiJson({
    status: 1,
    data: { init: true, installed: true, webSite_name: 'Tenon', forceTwoFactorBind: false, email_configured: true },
  })))
  await page.route('**/api/settings/schema', route => route.fulfill(apiJson({ status: 1, data: schemaPayload })))
  await page.route('**/api/settings/', route => route.fulfill(apiJson({
    status: 1,
    data: {
      security: { login_error_count: 5, password_level: 'medium' },
      disk_management: { enable_read: true },
    },
  })))
}

async function seedSession(page: Page): Promise<void> {
  await page.goto('/login')
  await page.evaluate(token => {
    localStorage.setItem('tenon-locale', 'zh-CN')
    localStorage.setItem('authStorageMode', 'session')
    sessionStorage.setItem('accessToken', token)
    sessionStorage.setItem('loginStatus', 'true')
    localStorage.setItem('accessToken', token)
    localStorage.setItem('loginStatus', 'true')
  }, ACCESS_TOKEN)
}

test.describe('系统设置侧栏搜索设置项', () => {
  test('按字段说明检索并点击跳转高亮', async ({ page }) => {
    await mockApis(page)
    await seedSession(page)
    await page.goto('/admin/settings')
    await expect(page.locator('.settings-section-heading__title')).toHaveText('登录与安全')

    const search = page.locator('.setting-sidebar__search input')
    await search.fill('设备')

    // 命中“启用磁盘信息采集”的说明文字，并展示所属分组与小节上下文
    const results = page.locator('.setting-sidebar__result')
    await expect(results).toHaveCount(1)
    await expect(results.first()).toContainText('启用磁盘信息采集')
    await expect(results.first()).toContainText('节点与观测')
    await expect(results.first()).toContainText('磁盘管理')

    await results.first().click()

    await expect(page.locator('.settings-section-heading__title')).toHaveText('节点与观测')
    await expect(page.locator('[data-setting-field="disk_management.enable_read"]')).toHaveClass(/setting-field--highlighted/)
  })

  test('显示字段标签匹配项，无匹配时显示空态', async ({ page }) => {
    await mockApis(page)
    await seedSession(page)
    await page.goto('/admin/settings')
    await expect(page.locator('.settings-section-heading__title')).toHaveText('登录与安全')

    const search = page.locator('.setting-sidebar__search input')
    await search.fill('密码强度')

    const results = page.locator('.setting-sidebar__result')
    await expect(results).toHaveCount(1)
    await expect(results.first()).toContainText('密码强度等级')

    await results.first().click()
    await expect(page.locator('.settings-section-heading__title')).toHaveText('登录与安全')
    await expect(page.locator('[data-setting-field="security.password_level"]')).toHaveClass(/setting-field--highlighted/)

    await search.fill('完全不存在的东西')
    await expect(page.locator('.setting-sidebar__result')).toHaveCount(0)
    await expect(page.locator('.setting-sidebar__empty')).toBeVisible()
  })
})
