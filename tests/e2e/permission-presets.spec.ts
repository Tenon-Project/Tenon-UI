import { expect, type Page, test } from '@playwright/test'
import { TEST_PUBLIC_KEY_BUNDLE } from './support/auth'

const ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJyb2xlLWFkbWluIn0.signature'
const USER = {
  id: 17, userName: 'permission-admin', realName: 'Permission Admin',
  email: 'permission-admin@example.test', enable2FA: false, isNewUser: false,
  permissions: ['permission.read', 'permission.manage'],
}
const GROUP = {
  id: 7, key: 'sample', name: '测试权限组', weight: 100, builtin: false, disable: false,
  memberCount: 0, nodeCount: 0, parents: [], parentLinks: [], nodes: [], effectivePermissions: {},
  revision: 4, updatedAt: '2026-12-02T00:00:00Z',
}

interface ApiResponseInit {
  status: number
  contentType: string
  body: string
}

/**
 * 构造符合宿主 HTTP 客户端约定的 JSON 响应。
 */
function apiJson(data: unknown, status = 200): ApiResponseInit {
  return {
    status,
    contentType: 'application/json',
    body: JSON.stringify(data),
  }
}

/**
 * 构造统一响应结构中的 data 包装。
 */
function apiData(data: unknown, status = 200): ApiResponseInit {
  return apiJson({ status: 1, data }, status)
}

/**
 * 为未单独声明的后端 API 提供默认响应，前端源码路径不应被拦截。
 */
async function mockUnhandledApiFallback(page: Page): Promise<void> {
  await page.route('**/api/**', route => {
    if (!new URL(route.request().url()).pathname.startsWith('/api/')) {
      return route.continue()
    }
    return route.fulfill(apiData([]))
  })
}

/**
 * Mock 页面初始化所需的公共 API，保证路由守卫以管理员身份放行。
 */
async function mockShellApis(page: Page): Promise<void> {
  await page.route('**/api/install/status**', route => route.fulfill(apiJson({
    status: 1,
    installed: true,
    data: { installed: true },
  })))
  await page.route('**/api/auth/status**', route => route.fulfill(apiData({
    authenticated: true,
    user_id: 17,
  })))
  await page.route('**/api/auth/public-key**', route => route.fulfill(apiData(TEST_PUBLIC_KEY_BUNDLE)))
  await page.route('**/api/auth/login**', route => route.fulfill(apiData({ access: ACCESS_TOKEN, refresh: ACCESS_TOKEN, user: USER })))
  await page.route('**/api/users/me**', route => route.fulfill(apiData(USER)))
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiData({
    init: true,
    installed: true,
    webSite_name: 'Tenon',
    forceTwoFactorBind: false,
    email_configured: true,
  })))
  await page.route('**/api/plugins/components**', route => route.fulfill(apiData([])))
  await page.route('**/api/plugins/slots/**', route => route.fulfill(apiData([])))
}

/**
 * Mock 权限页面列表、详情、权限项与预设接口。
 */
async function mockPermissionApis(page: Page, captureSubmit: (payload: unknown) => void): Promise<void> {
  await page.route('**/api/permissions/groups?**', route => route.fulfill(apiData({
    list: [GROUP],
    total: 1,
    currentPage: 1,
    maxPage: 1,
  })))
  await page.route('**/api/permissions/groups/7', async route => {
    if (route.request().method() === 'PUT') {
      captureSubmit(route.request().postDataJSON())
      await route.fulfill(apiData(GROUP))
      return
    }
    await route.fulfill(apiData(GROUP))
  })
  await page.route('**/api/permissions/catalog**', route => route.fulfill(apiData({ items: [
    { code: 'node.view', moduleId: 'node', categoryId: 'node', labelKey: '查看节点', descriptionKey: '', labelI18n: {}, descriptionI18n: {}, riskLevel: 'read', source: 'core' },
    { code: 'user.read', moduleId: 'user', categoryId: 'user', labelKey: '查看用户', descriptionKey: '', labelI18n: {}, descriptionI18n: {}, riskLevel: 'read', source: 'core' },
  ] })))
  await page.route('**/api/permissions/presets**', route => route.fulfill(apiData([
    {
      key: 'plugin.sample-plugin.viewer',
      moduleId: 'plugin.sample-plugin',
      title: { 'zh-CN': '示例观察者', en: 'Sample Observer' },
      description: { 'zh-CN': '查看示例数据', en: 'View sample data' },
      icon: 'mdi-eye-outline',
      codes: ['node.view'],
      nodes: [{ node: 'node.view', value: true }],
      source: 'plugin',
      order: 30,
    },
    {
      key: 'plugin.developer',
      moduleId: 'plugin',
      title: { 'zh-CN': '插件开发者', en: 'Plugin Developer' },
      description: { 'zh-CN': '开发插件', en: 'Develop plugins' },
      icon: 'mdi-puzzle-edit-outline',
      codes: ['user.read'],
      nodes: [{ node: 'user.read', value: true }],
      source: 'core',
      order: 40,
    },
  ])))
}

/**
 * 通过登录表单进入使用 API 夹具的权限页面。
 */
async function openPermissionPage(page: Page): Promise<void> {
  await page.goto('/login?redirect=%2Fadmin%2Fpermission')
  await page.locator('#login-account').fill('permission-admin')
  await page.locator('#login-password').fill('BrowserTest!2026')
  await page.locator('.login-submit').click()
  await expect(page).toHaveURL(/\/admin\/permission$/)
}

test.describe('LP permission presets with API fixtures', () => {
  test('移动端长权限组名称保持单行且操作可以横向滚动到达', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockUnhandledApiFallback(page)
    await mockShellApis(page)
    await mockPermissionApis(page, () => undefined)
    const longName = '跨区域数据中心生产环境只读运维权限组'
    await page.route('**/api/permissions/groups?**', route => route.fulfill(apiData({
      list: [
        { ...GROUP, name: longName, description: '可读取所有生产区域节点状态和告警信息，但不能执行变更或访问敏感配置。'.repeat(3) },
        { ...GROUP, id: 8, name: '跨区域数据中心内置管理员权限组', builtin: true },
      ],
      total: 2, currentPage: 1, maxPage: 1,
    })))
    await openPermissionPage(page)
    const identity = page.locator('.permission-group-identity').first()
    const name = identity.locator('span.font-weight-medium')
    const nameBox = await name.boundingBox()
    const fontSize = await name.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
    expect(nameBox?.width).toBeGreaterThanOrEqual(longName.length * fontSize * 0.95)
    expect(nameBox?.height).toBeLessThan(fontSize * 2)
    const builtinBadge = page.locator('.permission-group-identity').nth(1).getByText('内置', { exact: true })
    expect((await builtinBadge.boundingBox())?.height).toBeLessThan(30)
    const scrollArea = page.locator('.permission-groups-table .v-table__wrapper')
    expect(await scrollArea.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true)
    await page.screenshot({ path: '/tmp/sm-lp-mobile-long-name-fixture.png', fullPage: true, animations: 'disabled' })
    const actions = page.locator('.permission-group-actions').first()
    await scrollArea.hover()
    await page.mouse.wheel(1200, 0)
    await expect.poll(async () => (await actions.getByRole('button', { name: '删除', exact: true }).boundingBox())?.x ?? 999).toBeLessThan(390)
    const editBox = await actions.getByRole('button', { name: '编辑', exact: true }).boundingBox()
    const deleteBox = await actions.getByRole('button', { name: '删除', exact: true }).boundingBox()
    expect(editBox?.y).toBe(deleteBox?.y)
    expect(deleteBox?.x).toBeLessThan(390)
    await actions.getByRole('button', { name: '编辑', exact: true }).click()
    await expect(page.getByRole('dialog').getByText('编辑权限组', { exact: true })).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
    await actions.getByRole('button', { name: '删除', exact: true }).click()
    await expect(page.getByRole('dialog').getByText('删除权限组', { exact: true })).toBeVisible()
    await expect(page.getByRole('dialog').getByText(longName, { exact: true })).toBeVisible()
  })

  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    test(`管理员可以组合应用多个权限预设（${viewport.width}px）`, async ({ page }) => {
      await page.setViewportSize(viewport)
      let submittedPayload: unknown = null

      await mockUnhandledApiFallback(page)
      await mockShellApis(page)
      await mockPermissionApis(page, payload => {
        submittedPayload = payload
      })
      await openPermissionPage(page)

      if (viewport.width === 390) {
        await expect.poll(async () => (await page.locator('.sm-page').boundingBox())?.x ?? 999).toBeLessThan(24)
        await expect.poll(async () => (await page.locator('.sm-page').boundingBox())?.width ?? 0).toBeGreaterThan(340)
      }

      await page.getByRole('button', { name: '编辑' }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByText('编辑权限组', { exact: true })).toBeVisible()

      await dialog.getByText('示例观察者', { exact: true }).click()
      await dialog.getByText('插件开发者', { exact: true }).click()
      await dialog.getByRole('button', { name: '保存', exact: true }).click()

      await expect.poll(() => submittedPayload).not.toBeNull()
      expect(submittedPayload).toEqual({
        nodes: [
          { node: 'node.view', value: true, contexts: {}, expiresAt: null, remark: '' },
          { node: 'user.read', value: true, contexts: {}, expiresAt: null, remark: '' },
        ],
        expectedRevision: 4,
        expectedUpdatedAt: '2026-12-02T00:00:00Z',
      })
      if (viewport.width > 390) {
        await expect(dialog).not.toBeVisible()
        await page.setViewportSize({ width: 390, height: 844 })
        const resizedPage = await page.locator('.sm-page').boundingBox()
        expect(resizedPage?.x).toBeLessThan(24)
        expect(resizedPage?.width).toBeGreaterThan(340)
        await expect.poll(async () => (await page.locator('.sm-page').boundingBox())?.x ?? 999).toBeLessThan(24)
        await expect.poll(async () => (await page.locator('.sm-page').boundingBox())?.width ?? 0).toBeGreaterThan(340)
        await page.screenshot({ path: '/tmp/sm-lp-responsive-fixture.png', fullPage: true })
      }
    })
  }

  test('父组规则到期刷新失败后可以重试并显示备用拒绝规则', async ({ page }) => {
    await mockUnhandledApiFallback(page)
    await mockShellApis(page)
    await mockPermissionApis(page, () => undefined)
    await page.route('**/api/permissions/groups/7', route => route.fulfill(apiData({
      ...GROUP, parentLinks: [{ parentId: 8, contexts: {}, expiresAt: null }],
    })))
    let parentRequests = 0
    await page.route('**/api/permissions/groups/8', route => {
      parentRequests += 1
      if (parentRequests === 2) return route.fulfill(apiJson({ status: 0, message: 'Parent temporarily unavailable' }, 503))
      const allowed = parentRequests === 1
      return route.fulfill(apiData({
        ...GROUP, id: 8, key: 'parent', name: '父权限组', weight: 300,
        effectivePermissions: {
          'node.view': {
            allowed, value: allowed, reason: 'group', sourceGroupKey: 'parent', sourceGroupName: '父权限组',
            matchedNode: 'node.view', weight: 300, inheritanceChain: ['parent'],
            expiresAt: allowed ? new Date(Date.now() + 3000).toISOString() : null,
          },
        },
      }))
    })
    await openPermissionPage(page)
    await page.getByRole('button', { name: '编辑', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('.v-expansion-panel-title').filter({ hasText: '节点管理' }).click()
    const nodeCheckbox = dialog.locator('[title="node.view"] input[type="checkbox"]')
    await expect(nodeCheckbox).toBeChecked()
    await expect(dialog.getByText('部分父组详情加载失败，当前继承预览可能不完整')).toBeVisible({ timeout: 8000 })
    expect(parentRequests).toBe(2)
    await dialog.getByRole('button', { name: '重试', exact: true }).click()
    await expect(nodeCheckbox).not.toBeChecked()
    await expect(dialog.getByText('部分父组详情加载失败，当前继承预览可能不完整')).toHaveCount(0)
    expect(parentRequests).toBe(3)
  })
})

/**
 * 权限目录使用后端 PermissionSpec 的点分 i18n 键；这些键必须解析为真实文案，
 * 不能在角色编辑器里回落成原始 key。
 */
const DOTTED_CATALOG_ITEMS = [
  {
    code: 'agent.audit.read', moduleId: 'agent', categoryId: 'agent',
    labelKey: 'permission.agent.audit.read', descriptionKey: 'permission.agent.audit.read.desc',
    labelI18n: {}, descriptionI18n: {}, riskLevel: 'read', source: 'core',
  },
  {
    code: 'audit.terminal.read', moduleId: 'audit', categoryId: 'audit',
    labelKey: 'permission.audit.terminal.read', descriptionKey: 'permission.audit.terminal.read.desc',
    labelI18n: {}, descriptionI18n: {}, riskLevel: 'read', source: 'core',
  },
  {
    code: 'node.process.kill', moduleId: 'node_manager', categoryId: 'nodes.control',
    labelKey: 'permission.node.process.kill', descriptionKey: 'permission.node.process.kill.desc',
    labelI18n: {}, descriptionI18n: {}, riskLevel: 'danger', source: 'core',
  },
  {
    code: 'webStatus.edit', moduleId: 'web_status', categoryId: 'web_status',
    labelKey: 'permission.webStatus.edit', descriptionKey: '',
    labelI18n: {}, descriptionI18n: {}, riskLevel: 'write', source: 'core',
  },
]

/**
 * 以真实后端权限目录结构（点分 labelKey/descriptionKey）注册 mock 目录接口。
 */
async function mockDottedPermissionCatalog(page: Page): Promise<void> {
  await page.route('**/api/permissions/catalog**', route => route.fulfill(apiData({ items: DOTTED_CATALOG_ITEMS })))
}

test.describe('permission catalog dotted i18n keys', () => {
  test('中文角色编辑器把点分权限键渲染为本地化文案', async ({ page }) => {
    await mockUnhandledApiFallback(page)
    await mockShellApis(page)
    await mockPermissionApis(page, () => undefined)
    await mockDottedPermissionCatalog(page)
    await openPermissionPage(page)
    await page.getByRole('button', { name: '编辑', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('编辑权限组', { exact: true })).toBeVisible()

    await dialog.locator('.v-expansion-panel-title').filter({ hasText: 'AI Agent' }).click()
    await expect(dialog.getByText('查看 Agent 审计与用量', { exact: true })).toBeVisible()
    await expect(dialog.getByText('查看全局 Agent 审计记录与 Token 用量', { exact: true })).toBeVisible()

    await dialog.locator('.v-expansion-panel-title').filter({ hasText: '审计日志' }).click()
    await expect(dialog.getByText('查看终端录像', { exact: true })).toBeVisible()

    await dialog.locator('.v-expansion-panel-title').filter({ hasText: '节点管理' }).click()
    await expect(dialog.getByText('终止节点进程', { exact: true })).toBeVisible()
    await expect(dialog.getByText('向节点进程发送终止信号', { exact: true })).toBeVisible()

    await dialog.locator('.v-expansion-panel-title').filter({ hasText: '网页状态' }).click()
    await expect(dialog.getByText('修改网页状态', { exact: true })).toBeVisible()

    await expect(dialog.getByText(/^permission\./)).toHaveCount(0)
    await page.screenshot({ path: '/tmp/sm-permission-catalog-i18n-zh.png', fullPage: true, animations: 'disabled' })
  })
})

test.describe('permission catalog dotted i18n keys in English', () => {
  test.use({ locale: 'en-US' })

  test('英文角色编辑器把点分权限键渲染为英文文案', async ({ page }) => {
    await mockUnhandledApiFallback(page)
    await mockShellApis(page)
    await mockPermissionApis(page, () => undefined)
    await mockDottedPermissionCatalog(page)
    await openPermissionPage(page)
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Edit Group', { exact: true })).toBeVisible()

    await dialog.locator('.v-expansion-panel-title').filter({ hasText: 'AI Agent' }).click()
    await expect(dialog.getByText('View Agent Audit & Usage', { exact: true })).toBeVisible()

    await dialog.locator('.v-expansion-panel-title').filter({ hasText: 'Node Management' }).click()
    await expect(dialog.getByText('Kill Node Processes', { exact: true })).toBeVisible()

    await dialog.locator('.v-expansion-panel-title').filter({ hasText: 'Web Status' }).click()
    await expect(dialog.getByText('Edit Web Status', { exact: true })).toBeVisible()

    await expect(dialog.getByText(/^permission\./)).toHaveCount(0)
    await page.screenshot({ path: '/tmp/sm-permission-catalog-i18n-en.png', fullPage: true, animations: 'disabled' })
  })
})
