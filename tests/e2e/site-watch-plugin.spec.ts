import { expect, test, type Page } from '@playwright/test'

/**
 * 站点观测插件真实链路 E2E。
 *
 * 与目录内其他 mock 型 spec 不同：本文件要求真实 Django 后端（默认
 * http://127.0.0.1:8123，E2E_API_BASE 覆盖）+ 已启用 site_watch 插件，
 * 通过环境变量注入真实 JWT；不 mock 任何 API。插件前端为运行时编译，
 * 首次进入页面允许较长加载。
 */

const API_BASE = process.env.E2E_API_BASE || 'http://127.0.0.1:8123'
const TOKENS = JSON.parse(process.env.E2E_TOKENS || '{}') as {
  admin?: { token: string; userName: string }
  noperm?: { token: string; userName: string }
}

const PAGE_ROUTE = '/plugins/site_watch/page'
const PLUGIN_API = `${API_BASE}/api/plugins/site_watch`

async function authenticate(page: Page, token: string) {
  await page.goto('/login')
  await page.evaluate(({ jwt }) => {
    localStorage.setItem('tenon-locale', 'zh-CN')
    localStorage.setItem('authStorageMode', 'session')
    sessionStorage.setItem('accessToken', jwt)
    sessionStorage.setItem('loginStatus', 'true')
    localStorage.setItem('accessToken', jwt)
    localStorage.setItem('loginStatus', 'true')
  }, { jwt: token })
  await page.reload()
  await page.waitForLoadState('domcontentloaded')
}

async function openPluginPage(page: Page) {
  // 插件前端运行时编译，首次进入允许 30s。
  await page.goto(PAGE_ROUTE)
  await page.waitForSelector('.site-watch-page', { timeout: 30_000 })
}

async function apiGet(path: string, token: string) {
  return fetch(`${PLUGIN_API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  }).then(r => r.json())
}

test.describe('site_watch 管理员真实链路', () => {
  let adminToken = ''

  test.beforeAll(async ({ request }) => {
    adminToken = TOKENS.admin?.token || ''
    test.skip(!adminToken, '缺少 E2E_TOKENS（真实 JWT）')
    // 清理上次遗留数据，保证空态可复现
    const list = await apiGet('/sites?page=1&pageSize=100', adminToken)
    for (const site of list?.data?.list || []) {
      await fetch(`${PLUGIN_API}/sites/${site.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    }
  })

  test('空状态引导创建站点', async ({ page }) => {
    await authenticate(page, adminToken)
    await openPluginPage(page)
    await expect(page.getByText('暂无站点')).toBeVisible()
    await expect(page.getByRole('button', { name: '新建站点' }).first()).toBeVisible()
  })

  test('创建站点与端点并渲染列表', async ({ page }) => {
    await authenticate(page, adminToken)
    await openPluginPage(page)

    await page.getByRole('button', { name: '新建站点' }).first().click()
    await page.getByLabel('名称').fill('E2E 验收站点')
    await page.getByLabel('域名').fill('https://e2e.example.test')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('已保存')).toBeVisible()
    await expect(page.getByText('E2E 验收站点')).toBeVisible()

    // 创建监控项
    const card = page.locator('.site-watch-card', { hasText: 'E2E 验收站点' })
    await card.getByRole('button', { name: '添加监控项' }).click()
    await page.getByLabel('名称').fill('首页')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('已保存')).toBeVisible()
    await expect(card.getByText('首页', { exact: true })).toBeVisible()
    await expect(card.getByText('待检测')).toBeVisible()
  })

  test('表单校验：必填与域名格式', async ({ page }) => {
    await authenticate(page, adminToken)
    await openPluginPage(page)

    await page.getByRole('button', { name: '新建站点' }).first().click()
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('必填').first()).toBeVisible()
    await page.getByLabel('名称').fill('校验站点')
    await page.getByLabel('域名').fill('not a domain!!')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('域名格式不正确')).toBeVisible()
    await page.getByRole('button', { name: '取消' }).click()
  })

  test('编辑端点与删除站点（含确认对话框）', async ({ page }) => {
    await authenticate(page, adminToken)
    await openPluginPage(page)

    // 前置：确保有站点（API 预置后必须刷新，页面无后台自动重拉）
    const existing = await apiGet('/sites?page=1&pageSize=50', adminToken)
    if (!existing?.data?.list?.length) {
      await fetch(`${PLUGIN_API}/sites`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'E2E 验收站点', domain: 'https://e2e.example.test' }),
      })
    }
    await page.reload()
    await page.waitForSelector('.site-watch-page', { timeout: 30_000 })

    const card = page.locator('.site-watch-card', { hasText: 'E2E 验收站点' })
    // 站点头部菜单（dots-vertical）→ 编辑
    await card.locator('.v-card-item').getByRole('button').click()
    await page.getByRole('listitem').filter({ hasText: '编辑' }).click()
    const nameField = page.getByLabel('名称')
    await nameField.fill('E2E 验收站点（改名）')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('E2E 验收站点（改名）')).toBeVisible()

    // 删除：危险操作必须二次确认
    await page.locator('.site-watch-card', { hasText: 'E2E 验收站点（改名）' })
      .locator('.v-card-item').getByRole('button').click()
    await page.getByRole('listitem').filter({ hasText: '删除' }).click()
    await expect(page.getByText('确定删除站点')).toBeVisible()
    await page.locator('.v-dialog').last().getByRole('button', { name: '删除' }).click()
    await expect(page.getByText('暂无站点')).toBeVisible()
  })

  test('页面刷新后状态恢复', async ({ page }) => {
    await authenticate(page, adminToken)
    await openPluginPage(page)
    await page.getByRole('button', { name: '新建站点' }).first().click()
    await page.getByLabel('名称').fill('刷新恢复站点')
    await page.getByLabel('域名').fill('https://refresh.example.test')
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('刷新恢复站点')).toBeVisible()

    await page.reload()
    await page.waitForSelector('.site-watch-page', { timeout: 30_000 })
    await expect(page.getByText('刷新恢复站点')).toBeVisible()

    // 清理
    const list = await apiGet('/sites?page=1&pageSize=50', adminToken)
    for (const site of list?.data?.list || []) {
      await fetch(`${PLUGIN_API}/sites/${site.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    }
  })
})

test.describe('site_watch 无权限用户', () => {
  test('直接输入插件 URL 被拒绝，不渲染插件页面', async ({ page }) => {
    const noperm = TOKENS.noperm?.token || ''
    test.skip(!noperm, '缺少 E2E_TOKENS.noperm')
    await authenticate(page, noperm)
    await page.goto(PAGE_ROUTE)
    // 运行时加载器按权限过滤组件；无权限时页面不应渲染插件内容
    await page.waitForTimeout(3000)
    await expect(page.locator('.site-watch-page')).toHaveCount(0)
    // 也不应出现站点监控菜单
    await expect(page.getByRole('menuitem', { name: '站点监控' })).toHaveCount(0)
  })

  test('无权限直连插件 API 被拒', async ({ request }) => {
    const noperm = TOKENS.noperm?.token || ''
    test.skip(!noperm, '缺少 E2E_TOKENS.noperm')
    const response = await request.get(`${PLUGIN_API}/sites`, {
      headers: { Authorization: `Bearer ${noperm}` },
    })
    expect([403, 404]).toContain(response.status())
  })
})
