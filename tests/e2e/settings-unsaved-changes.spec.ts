import { expect, type Page, test } from '@playwright/test'

/**
 * 系统设置未保存修改确认的浏览器回归。
 *
 * 历史缺陷：切换分区时用原生 window.confirm，取消后把 activeSection 写回旧值，
 * 又触发同一个 watch，造成取消按钮无限弹窗、永远切不出去。
 * 本用例在真实页面验证：确认走项目模态框、取消原地停留且不再弹窗、
 * 确定后进入目标分区并清除未保存标记。
 */

const ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzZXR0aW5ncy1lMmUifQ.signature'

const CONFIRM_DIALOG = '[data-test="server-confirm-dialog"]'

function apiJson(payload: unknown): { status: number; contentType: string; body: string } {
  return { status: 200, contentType: 'application/json', body: JSON.stringify(payload) }
}

function apiData(data: unknown): { status: number; contentType: string; body: string } {
  return apiJson({ status: 1, data })
}

const schemaPayload = {
  navigation: [
    {
      key: 'group_a',
      title: '分组 A',
      title_key: '',
      order: 10,
      sections: [{ key: 'base', title: '基础', title_key: '' }],
    },
    {
      key: 'group_b',
      title: '分组 B',
      title_key: '',
      order: 20,
      sections: [{ key: 'security', title: '安全', title_key: '' }],
    },
  ],
  sections: {
    base: {
      website_name: { data_type: 'str', value: 'Tenon', ui: { label: '站点名称', hint: '显示在标题栏', order: 10 } },
    },
    security: {
      session_timeout: { data_type: 'int', value: 30, ui: { label: '会话超时', hint: '分钟', order: 10 } },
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
      userName: 'settings-e2e',
      realName: 'Settings E2E',
      email: 'settings-e2e@example.test',
      enable2FA: false,
      isNewUser: false,
      permissions: ['changeSettings'],
    },
  })))
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiJson({
    status: 1,
    data: { init: true, installed: true, webSite_name: 'Tenon', forceTwoFactorBind: false, email_configured: true },
  })))
  await page.route('**/api/settings/schema', route => route.fulfill(apiJson({ status: 1, data: schemaPayload })))
  await page.route('**/api/settings/', route => route.fulfill(apiJson({
    status: 1,
    data: { base: { website_name: 'Tenon' }, security: { session_timeout: 30 } },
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

/** 打开设置页并把首个字段改成未保存状态。 */
async function openSettingsWithDirtyField(page: Page): Promise<void> {
  await page.goto('/admin/settings')
  await expect(page.locator('.settings-section-heading__title')).toHaveText('分组 A')
  await page.locator('.settings-panel input').first().fill('Changed-Value')
  await expect(page.locator('.settings-section-heading .v-chip')).toBeVisible()
}

test.describe('系统设置未保存修改确认', () => {
  test('取消后停留在原分区，不再重复弹窗，并保留已输入内容', async ({ page }) => {
    await mockApis(page)
    await seedSession(page)
    await openSettingsWithDirtyField(page)

    // 记录任何原生 confirm：本用例要求完全不用浏览器原生弹窗
    let nativeDialogs = 0
    page.on('dialog', async dialog => {
      nativeDialogs += 1
      await dialog.dismiss()
    })

    await page.locator('.setting-sidebar__item').filter({ hasText: '分组 B' }).click()

    // 走项目统一的模态框
    await expect(page.locator(CONFIRM_DIALOG)).toBeVisible()
    await expect(page.locator(CONFIRM_DIALOG)).toContainText('放弃未保存的修改？')

    await page.locator('.server-confirm-dialog__cancel').click()

    // 取消：仍在分组 A，未保存标记与输入内容都还在，且没有再弹窗
    await expect(page.locator('.settings-section-heading__title')).toHaveText('分组 A')
    await expect(page.locator(CONFIRM_DIALOG)).toHaveCount(0)
    await expect(page.locator('.settings-section-heading .v-chip')).toBeVisible()
    await expect(page.locator('.settings-panel input').first()).toHaveValue('Changed-Value')
    expect(nativeDialogs, '不应使用浏览器原生 confirm').toBe(0)

    // 再等一会，确认不会因为回写 activeSection 而反复弹窗
    await page.waitForTimeout(600)
    await expect(page.locator(CONFIRM_DIALOG)).toHaveCount(0)
  })

  test('确定后进入目标分区并清除未保存修改', async ({ page }) => {
    await mockApis(page)
    await seedSession(page)
    await openSettingsWithDirtyField(page)

    await page.locator('.setting-sidebar__item').filter({ hasText: '分组 B' }).click()
    await expect(page.locator(CONFIRM_DIALOG)).toBeVisible()
    await page.locator('.server-confirm-dialog__confirm').click()

    await expect(page.locator('.settings-section-heading__title')).toHaveText('分组 B')
    await expect(page.locator('.settings-section-heading .v-chip')).toHaveCount(0)
    await expect(page.locator(CONFIRM_DIALOG)).toHaveCount(0)
  })

  test('没有未保存修改时切换分区不弹确认', async ({ page }) => {
    await mockApis(page)
    await seedSession(page)

    await page.goto('/admin/settings')
    await expect(page.locator('.settings-section-heading__title')).toHaveText('分组 A')

    await page.locator('.setting-sidebar__item').filter({ hasText: '分组 B' }).click()

    await expect(page.locator('.settings-section-heading__title')).toHaveText('分组 B')
    await expect(page.locator(CONFIRM_DIALOG)).toHaveCount(0)
  })
})
