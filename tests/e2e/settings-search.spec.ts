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

  test('设置栏分组、日志内嵌与管理页面窄屏视觉回归', async ({ page }, testInfo) => {
    await mockApis(page)
    await page.route('**/api/users/me**', route => route.fulfill(apiData({
      id: 42, userName: 'ui-fixture', realName: '界面验收', email: 'ui@example.test',
      enable2FA: false, isNewUser: false,
      permissions: ['setting.manage', 'setting.log_storage.read', 'setting.log_storage.manage',
        'setting.log_storage.probe', 'setting.log_storage.migrate', 'user.read', 'user.manage',
        'plugin.manage', 'container_image.manage', 'openapi.key.manage', 'guard.policy.manage'],
    })))
    const pluginKey = 'plugin.ui-fixture'
    await page.route('**/api/settings/schema', route => route.fulfill(apiData({
      navigation: [...schemaPayload.navigation, {
        key: 'plugin_configs', title: '插件配置', order: 200,
        sections: [{ key: pluginKey, title: '动态注册插件设置' }],
      }],
      sections: { ...schemaPayload.sections, [pluginKey]: {
        feature: { data_type: 'bool', default_value: true, ui: { label: '插件测试开关', component: 'switch' } },
      } },
    })))
    await page.route('**/api/settings/', route => {
      expect(route.request().method()).toBe('GET')
      return route.fulfill(apiData({
        security: { login_error_count: 5, password_level: 'medium' },
        disk_management: { enable_read: true }, [pluginKey]: { feature: true },
      }))
    })
    await page.route('**/api/settings/log-storage/config', route => route.fulfill(apiData({
      driver: 'django', profile_id: '00000000-0000-4000-8000-000000000000',
      epoch: '1', profile_revision: '1', active_migration_id: null,
    })))
    await page.route('**/api/settings/log-storage/health', route => route.fulfill(apiData({
      pending_count: '0', epoch: '1', read_state: 'up', write_state: 'up',
    })))
    await page.route('**/api/users/?*', route => route.fulfill(apiData({
      list: Array.from({ length: 5 }, (_, index) => ({
        id: index + 1, userName: 'fixture_' + (index + 1), realName: '验收用户 ' + (index + 1),
        email: 'fixture' + index + '@example.test', disable: false, enable2FA: false,
        maxLoginDevices: 3,
      })), currentPage: 1, maxPage: 1, total: 5,
    })))
    await page.route('**/api/scheduler/overview/', route => route.fulfill(apiData({
      runner_active: true, total: 119, running: 0, builtin_count: 59, plugin_count: 60, jobs: [],
    })))
    await page.route('**/api/container-images/registry-info**', route => route.fulfill(apiData({ auth_configured: false })))
    await page.route('**/api/container-images/**', route => {
      if (route.request().url().includes('registry-info')) return route.fulfill(apiData({ auth_configured: false }))
      if (route.request().method() === 'POST' && route.request().url().endsWith('/push-sessions')) {
        expect(route.request().postDataJSON()).toEqual({ auto_scope: true })
        return route.fulfill(apiData({ id: 'fixture-push', username: 'upload-fixture', password: 'fixture-secret',
          registry_host: 'registry.fixture.test:443', status: 'active', auto_scope: true }))
      }
      if (route.request().url().endsWith('/push-sessions/fixture-push')) {
        return route.fulfill(apiData({ id: 'fixture-push', username: 'upload-fixture', registry_host: 'registry.fixture.test:443',
          status: 'active', auto_scope: true }))
      }
      expect(route.request().method()).toBe('GET')
      return route.fulfill(apiData({ list: [], total: 0, maxPage: 1, currentPage: 1 }))
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    await seedSession(page)
    await page.goto('/admin/settings')
    await expect(page.locator('.setting-sidebar__group-label')).toHaveText(['系统设置', '插件设置'])
    await expect(page.locator('.setting-sidebar__item').getByText('开放 API 凭据')).toBeVisible()
    await expect(page.locator('.settings-group-nav')).toHaveCount(0)
    await page.locator('.setting-sidebar__item').getByText('动态注册插件设置').click()
    await expect(page.locator('[data-setting-field="plugin.ui-fixture.feature"]')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('settings-plugin-desktop.png') })
    await page.locator('.setting-sidebar__item').getByText('日志存储', { exact: true }).click()
    await expect(page.locator('.log-storage-settings')).toContainText('当前主数据库')
    await expect(page.locator('.v-overlay--active')).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath('settings-logs-desktop.png') })
    await page.setViewportSize({ width: 720, height: 900 })
    await expect(page.locator('.setting-sidebar__group-label')).toHaveText(['系统设置', '插件设置'])
    await page.screenshot({ path: testInfo.outputPath('settings-logs-narrow.png') })

    await page.setViewportSize({ width: 1150, height: 900 })
    await page.goto('/admin/users')
    await expect(page.locator('.user-manager-layout__table tbody tr')).toHaveCount(5)
    const tableHeight = await page.locator('.user-manager-layout__table').evaluate(el => el.getBoundingClientRect().height)
    expect(tableHeight).toBeLessThan(500)
    await page.screenshot({ path: testInfo.outputPath('users-narrow.png') })
    await page.goto('/admin/scheduler/jobs')
    const numbers = page.locator('.scheduler-summary-tile strong')
    await expect(numbers).toHaveCount(4)
    await expect(numbers.nth(1)).toHaveText('119')
    const fontSizes = await numbers.evaluateAll(elements => elements.map(el =>
      getComputedStyle(el.querySelector('.app-animated-number') || el).fontSize,
    ))
    expect(new Set(fontSizes).size).toBe(1)
    await page.screenshot({ path: testInfo.outputPath('scheduler-narrow.png') })
    await page.setViewportSize({ width: 900, height: 650 })
    await page.goto('/admin/container-images')
    await page.getByRole('button', { name: '上传镜像', exact: true }).click()
    // data-test is an explicit custom contract in this application.
    const push = page.locator('[data-test="container-image-push-dialog"]')
    await expect(push.getByText(/docker login registry.fixture.test:443/)).toBeVisible()
    await expect(push.locator('input, select, textarea')).toHaveCount(0)
    await expect(push).not.toContainText('fixture-secret')
    await expect(push).not.toContainText('docker tag')
    await expect(push.locator('[data-test="container-image-push-registry-warning"]')).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath('container-push-narrow.png') })
  })
})
