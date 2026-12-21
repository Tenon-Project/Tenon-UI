import { expect, test, type Page, type Route } from '@playwright/test'

// 结构合法的占位令牌：签名段是固定占位串，不包含任何真实凭据。
const ACCESS_TOKEN = [
  'eyJhbGciOiJIUzI1NiJ9',
  'eyJzdWIiOiJhZ2VudC1zZXR0aW5ncy1lMmUifQ',
  'placeholder-signature',
].join('.')

interface ProviderRecord {
  id: string
  provider_key: string
  display_name: string
  endpoint_type: string
  is_default: boolean
  enabled: boolean
  version: number
  models?: Array<Record<string, unknown>>
}

const baseUser = {
  id: 9,
  userName: 'agent-settings-admin',
  realName: 'Agent Settings Admin',
  email: 'agent-settings@example.test',
  enable2FA: false,
  isNewUser: false,
  roleId: null,
  roleIds: [],
  roleName: null,
}

function apiJson(payload: unknown): { status: number; contentType: string; body: string } {
  return { status: 200, contentType: 'application/json', body: JSON.stringify(payload) }
}

function apiData(data: unknown): { status: number; contentType: string; body: string } {
  return apiJson({ status: 1, data })
}

/** 通过登录页写入真实会话 token，等价于用户在浏览器完成登录。 */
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

/** 安装通用接口响应，权限按用例注入。 */
async function installBaseRoutes(page: Page, permissions: string[]): Promise<void> {
  // 先注册兜底：其余未显式模拟的 /api/* 一律返回空成功，避免真实 401 触发登出。
  await page.route(/^https?:\/\/[^/]+\/api\//, route => route.fulfill(apiData({})))
  await page.route('**/api/install/status', route => route.fulfill(apiData({ installed: true })))
  await page.route('**/api/auth/status', route => route.fulfill(apiData({ authenticated: true, user_id: baseUser.id })))
  await page.route('**/api/users/me', route => route.fulfill(apiJson({
    data: {
      ...baseUser,
      permissions,
    },
  })))
  await page.route('**/api/settings/server-config', route => route.fulfill(apiJson({
    status: 1,
    data: {
      init: true,
      installed: true,
      webSite_name: 'Tenon',
      forceTwoFactorBind: false,
      email_configured: true,
    },
  })))
  await page.route('**/api/plugins/', route => route.fulfill(apiData([])))
  await page.route('**/api/agent/subagent-profiles', route => route.fulfill(apiData({
    list: [],
    can_manage_system: false,
  })))
  await page.route('**/api/agent/subagent-profiles/options', route => route.fulfill(apiData({
    models: [],
    tools: [],
    can_manage_system: false,
  })))
}

test('系统设置不会把 hidden 的对象字段渲染成 [object Object]', async ({ page }) => {
  await installBaseRoutes(page, ['setting.manage'])
  await page.route('**/api/settings/schema', route => route.fulfill(apiJson({
    status: 1,
    data: {
      sections: {
        guard: {
          approval_backend: {
            data_type: 'str',
            default_value: 'builtin',
            ui: { label: '团队审批后端', component: 'text', order: 80 },
          },
          approval_backend_by_kind: {
            data_type: 'dict',
            default_value: {},
            ui: { label: '按类型指定审批后端', component: 'hidden', order: 90 },
          },
        },
      },
      navigation: [{
        key: 'guard',
        title: '自动审核',
        order: 10,
        sections: [{ key: 'guard', title: '自动审核' }],
      }],
    },
  })))
  await page.route('**/api/settings/', route => {
    const method = route.request().method()
    if (method === 'PUT') {
      return route.fulfill(apiJson({ status: 1, data: {} }))
    }
    return route.fulfill(apiJson({
      status: 1,
      data: {
        guard: {
          approval_backend: 'builtin',
          approval_backend_by_kind: { 'cluster.command.execute': 'builtin' },
        },
      },
    }))
  })

  await seedSession(page)
  await page.goto('/admin/settings')

  await expect(page.getByText('团队审批后端')).toBeVisible()
  await expect(page.getByText('按类型指定审批后端')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('[object Object]')
})

test('Agent 设置新增供应商后模型授权下拉无需刷新即可见', async ({ page }) => {
  const providers: ProviderRecord[] = [
    {
      id: 'p-1',
      provider_key: 'llama-swap',
      display_name: 'llama-swap',
      endpoint_type: 'openai',
      is_default: true,
      enabled: true,
      version: 1,
      models: [{ name: 'deepseek-flash', display_name: 'DeepSeek Flash', enabled: true }],
    },
  ]
  let navigations = 0
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame()) navigations += 1
  })

  await installBaseRoutes(page, ['agent.use', 'agent.manage'])
  await page.route('**/api/agent/providers/*', async (route: Route) => {
    if (route.request().method() === 'DELETE') {
      const providerId = new URL(route.request().url()).pathname.split('/').pop() || ''
      const index = providers.findIndex(item => item.id === providerId)
      if (index >= 0) providers.splice(index, 1)
      return route.fulfill(apiJson({ status: 1, data: { deleted: true } }))
    }
    return route.fulfill(apiJson({ status: 1, data: {} }))
  })
  await page.route('**/api/agent/providers', async (route: Route) => {
    const method = route.request().method()
    if (method === 'POST') {
      const payload = route.request().postDataJSON() as Record<string, unknown>
      const providerKey = String(payload.provider_key || '')
      providers.push({
        id: `p-${providers.length + 1}`,
        provider_key: providerKey,
        display_name: String(payload.display_name || providerKey),
        endpoint_type: String(payload.endpoint_type || 'openai'),
        is_default: Boolean(payload.is_default),
        enabled: payload.enabled !== false,
        version: 1,
        models: [],
      })
      return route.fulfill(apiJson({ status: 1, data: { id: `p-${providers.length}`, provider_key: providerKey } }))
    }
    return route.fulfill(apiJson({
      status: 1,
      data: { list: providers, maxPage: 1, currentPage: 1 },
    }))
  })
  await page.route('**/api/agent/model-grants', route => route.fulfill(apiJson({
    status: 1,
    data: {
      list: [],
      roles: [{ id: 'r-1', key: 'admin', name: '管理员' }],
      providers: providers.map(item => ({
        provider_key: item.provider_key,
        display_name: item.display_name,
      })),
    },
  })))
  await page.route('**/api/agent/models', route => route.fulfill(apiJson({
    status: 1,
    data: {
      models: providers.flatMap(item => (item.models || []).map(model => ({
        provider_key: item.provider_key,
        model_name: String(model.name || ''),
      }))),
    },
  })))

  await seedSession(page)
  await page.goto('/agent/settings')
  await page.getByRole('button', { name: '供应商' }).click()
  const grantProvider = page.locator('[data-test="model-grant-provider"]')
  await expect(grantProvider).toBeVisible()
  await expect(grantProvider.locator('option[value="llama-swap"]')).toHaveCount(1)

  const navigationsBeforeSave = navigations
  await page.getByRole('button', { name: '添加供应商' }).click()
  await page.locator('[data-test="provider-display-name"]').fill('DeepSeek')
  await page.locator('[data-test="provider-key"]').fill('deepseek')
  await page.locator('[data-test="provider-api-key"]').fill('sk-browser-test')
  await page.getByRole('button', { name: '保存', exact: true }).click()

  await expect(grantProvider.locator('option[value="deepseek"]')).toHaveCount(1)
  await expect(grantProvider.locator('option[value="deepseek"]')).toHaveText('DeepSeek')

  // 在授权表单选中新供应商后删除该供应商：选项立即移除且已选值被清理。
  await grantProvider.selectOption('deepseek')
  const providerManager = page.locator('[data-test="provider-manager"]')
  await providerManager.getByRole('button', { name: '删除' }).nth(1).click()
  const confirmDialog = providerManager.locator('[data-test="agent-danger-confirm-dialog"]')
  await expect(confirmDialog).toBeVisible()
  await confirmDialog.locator('.aui-settings-danger').click()
  await expect(grantProvider.locator('option[value="deepseek"]')).toHaveCount(0)
  await expect(grantProvider).toHaveValue('')
  expect(navigations).toBe(navigationsBeforeSave)
})
