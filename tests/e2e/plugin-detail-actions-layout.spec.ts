import { expect, type Page, test } from '@playwright/test'

/**
 * 插件详情弹窗操作区布局回归。
 *
 * 英文本地化文案（Permission Approval / Package Management）比中文长，
 * 曾因按钮内容 `white-space: nowrap` 撑出网格单元格并压到相邻按钮上。
 * 本用例在真实浏览器中打开插件详情，逐个测量按钮与其文本的几何关系，
 * 保证文案换行而不是溢出遮挡，并覆盖桌面与移动视口。
 */

const ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwbHVnaW4tZGV0YWlsLWxheW91dCJ9.signature'

type Locale = 'zh-CN' | 'en'

type Rect = { x: number; y: number; width: number; height: number }

function apiJson(payload: unknown): { status: number; contentType: string; body: string } {
  return { status: 200, contentType: 'application/json', body: JSON.stringify(payload) }
}

function apiData(data: unknown): { status: number; contentType: string; body: string } {
  return apiJson({ status: 1, data })
}

async function mockApis(page: Page): Promise<void> {
  await page.route('**/api/**', route => {
    const pathname = new URL(route.request().url()).pathname
    if (!pathname.startsWith('/api/')) return route.continue()
    return route.fulfill(apiData([]))
  })
  await page.route('**/api/install/status**', route => route.fulfill(apiJson({
    status: 1,
    installed: true,
    data: { installed: true },
  })))
  await page.route('**/api/auth/status**', route => route.fulfill(apiJson({
    status: 1,
    data: { authenticated: true, user_id: 42 },
  })))
  await page.route('**/api/users/me**', route => route.fulfill(apiJson({
    data: {
      id: 42,
      userName: 'plugin-layout',
      realName: 'Plugin Layout',
      email: 'plugin-layout@example.test',
      enable2FA: false,
      isNewUser: false,
      permissions: ['plugin.manage'],
    },
  })))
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
  await page.route('**/api/plugins/', route => route.fulfill(apiData([
    {
      id: 'example-agent',
      name: 'Agent Core',
      version: '1.0.0',
      status: 'enabled',
      description: 'Agent 平台插件。',
      author: 'Tenon',
      loaded: true,
      sandbox_disabled: false,
      config_entry: { entry: 'frontend/Config.vue' },
      lifecycle: { enabled_dependents: [] },
    },
  ])))
  await page.route('**/api/plugins/example-agent', route => route.fulfill(apiData({
    id: 'example-agent',
    name: 'Agent Core',
    version: '1.0.0',
    status: 'enabled',
    description: 'Agent 平台插件，负责 UI、REST/WS 入口、会话状态机与 Provider 编排。',
    author: 'Tenon',
    loaded: true,
    sandbox_disabled: false,
    installed_at: '2026-11-07T03:27:51Z',
    config_entry: { entry: 'frontend/Config.vue' },
    lifecycle: {
      enabled_dependents: [
        { id: 'agent-ops-module', name: 'Agent 运维操作模块', version: '1.2.0', enabled: true, installed: true, version_satisfied: true },
      ],
    },
  })))
}

async function seedSession(page: Page, locale: Locale): Promise<void> {
  await page.goto('/login')
  await page.evaluate(({ token, currentLocale }) => {
    localStorage.setItem('tenon-locale', currentLocale)
    localStorage.setItem('authStorageMode', 'session')
    sessionStorage.setItem('accessToken', token)
    sessionStorage.setItem('loginStatus', 'true')
    localStorage.setItem('accessToken', token)
    localStorage.setItem('loginStatus', 'true')
  }, { token: ACCESS_TOKEN, currentLocale: locale })
}

async function openPluginDetail(page: Page): Promise<void> {
  await page.goto('/plugins')
  await page.locator('.plugin-list__item').filter({ hasText: 'Agent Core' }).click()
  await expect(page.locator('.plugin-detail__actions')).toBeVisible()
}

async function measureButtons(page: Page): Promise<Array<{ label: string; button: Rect; content: Rect; textTransform: string; letterSpacing: string }>> {
  return page.locator('.plugin-detail__actions .v-btn').evaluateAll(nodes => nodes.map(node => {
    const content = node.querySelector('.v-btn__content') as HTMLElement | null
    const buttonRect = node.getBoundingClientRect()
    const contentRect = (content || node).getBoundingClientRect()
    const computed = window.getComputedStyle(node)
    return {
      label: (node.textContent || '').trim(),
      button: { x: buttonRect.x, y: buttonRect.y, width: buttonRect.width, height: buttonRect.height },
      content: { x: contentRect.x, y: contentRect.y, width: contentRect.width, height: contentRect.height },
      textTransform: computed.textTransform,
      letterSpacing: computed.letterSpacing,
    }
  }))
}

function assertNoOverflow(measured: Array<{ label: string; button: Rect; content: Rect }>): void {
  expect(measured.length).toBeGreaterThan(0)
  for (const item of measured) {
    // 文本允许换行，但不允许横向溢出按钮本身
    expect(item.content.width, `按钮「${item.label}」的文案宽度溢出按钮`).toBeLessThanOrEqual(item.button.width + 1)
    expect(item.content.x, `按钮「${item.label}」的文案左边界越出按钮`).toBeGreaterThanOrEqual(item.button.x - 1)
    expect(item.content.x + item.content.width, `按钮「${item.label}」的文案右边界越出按钮`)
      .toBeLessThanOrEqual(item.button.x + item.button.width + 1)
  }
}

function assertNoOverlap(measured: Array<{ label: string; button: Rect }>): void {
  for (let i = 0; i < measured.length; i += 1) {
    for (let j = i + 1; j < measured.length; j += 1) {
      const a = measured[i]
      const b = measured[j]
      const overlapX = Math.min(a.button.x + a.button.width, b.button.x + b.button.width) - Math.max(a.button.x, b.button.x)
      const overlapY = Math.min(a.button.y + a.button.height, b.button.y + b.button.height) - Math.max(a.button.y, b.button.y)
      expect(
        overlapX > 1 && overlapY > 1,
        `按钮「${a.label}」与「${b.label}」互相遮挡（横向重叠 ${overlapX.toFixed(1)}px，纵向重叠 ${overlapY.toFixed(1)}px）`,
      ).toBe(false)
    }
  }
}

const viewports = [
  { name: '桌面', width: 1440, height: 900 },
  { name: '窄屏', width: 760, height: 900 },
  { name: '移动端', width: 390, height: 844 },
]

for (const locale of ['zh-CN', 'en'] as const) {
  for (const viewport of viewports) {
    test(`插件详情操作区在 ${locale} / ${viewport.name} 下不溢出、不遮挡`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await mockApis(page)
      await seedSession(page, locale)
      await openPluginDetail(page)

      const measured = await measureButtons(page)
      assertNoOverflow(measured)
      assertNoOverlap(measured)

      // 每个按钮的文案必须完整渲染（换行后仍可见全部文字）
      for (const item of measured) {
        expect(item.label.length, '按钮文案不应为空').toBeGreaterThan(0)
        expect(item.content.height).toBeLessThanOrEqual(item.button.height + 1)
        // Vuetify 默认 uppercase 会把长标签变成全大写并加宽字距，项目统一取消
        expect(item.textTransform, `按钮「${item.label}」仍在强制大小写转换`).not.toBe('uppercase')
        expect(item.letterSpacing, `按钮「${item.label}」仍带有加宽字距`).toBe('normal')
      }

      // 状态徽章收拢在标题栏，且模态头紧凑不过高（避免大白块）
      const topbar = page.locator('.plugin-detail__topbar')
      await expect(topbar.locator('.plugin-detail__status-chip')).toBeVisible()
      const topbarBox = await topbar.boundingBox()
      expect(topbarBox?.height ?? 999, '插件模态头高度应保持紧凑（<= 68px）').toBeLessThanOrEqual(68)
      await expect(page.locator('.plugin-detail__meta-grid')).toBeVisible()
      await expect(page.locator('.plugin-detail__footer')).toBeVisible()

      // 低频运维操作收进「更多操作」菜单且点击后可达
      await page.locator('.plugin-detail__more-btn').click()
      await expect(page.locator('.plugin-detail__more-menu')).toBeVisible()
      await expect(page.locator('.plugin-detail__more-menu .v-list-item')).toHaveCount(2)
    })
  }
}
