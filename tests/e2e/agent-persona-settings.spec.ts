import { expect, type Page, test } from '@playwright/test'

/**
 * Agent 个性化设置的浏览器回归。
 *
 * 覆盖：设置页「个性化」分组的读写往返、保存后刷新恢复、
 * 「在账号菜单中显示 AI 助手」开关对账号菜单入口的真实显隐。
 * 后端经路由模拟（返回内存中的可变状态），页面交互全部真实点击。
 */

const ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwZXJzb25hLWUyZSJ9.signature'

const DOCK_LAUNCHER = '[data-test="header-agent-action"]'
const FLOATING = '.agent-chat-dock__launcher--floating'

const DEFAULT_PREFERENCES = {
  base_style: 'default',
  warmth: 'default',
  enthusiasm: 'default',
  emoji_usage: 'default',
  visual_answers: 'default',
  headers_lists: 'default',
  custom_instructions: '',
  show_dock: true,
}

function apiJson(payload: unknown): { status: number; contentType: string; body: string } {
  return { status: 200, contentType: 'application/json', body: JSON.stringify(payload) }
}

function apiData(data: unknown): { status: number; contentType: string; body: string } {
  return apiJson({ status: 1, data })
}

test.describe('Agent 个性化设置', () => {
  let preferences: Record<string, unknown>

  test.beforeEach(() => {
    preferences = { ...DEFAULT_PREFERENCES }
  })

  /** 拦截个性化读写并维护内存状态；其余接口走兜底空数据。 */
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
        userName: 'persona-e2e',
        realName: 'Persona E2E',
        email: 'persona-e2e@example.test',
        enable2FA: false,
        isNewUser: false,
        permissions: ['agent.use'],
      },
    })))
    await page.route('**/api/agent/user-preferences', async route => {
      if (route.request().method() === 'PUT') {
        preferences = { ...preferences, ...(route.request().postDataJSON() as Record<string, unknown>) }
        return route.fulfill(apiData(preferences))
      }
      return route.fulfill(apiData(preferences))
    })
    await page.route('**/api/agent/subagent-profiles/options', route => route.fulfill(apiData({
      models: [], tools: [], can_manage_system: false,
    })))
    await page.route('**/api/agent/subagent-profiles', route => route.fulfill(apiData({
      list: [], can_manage_system: false,
    })))
  }

  async function seedSession(page: Page): Promise<void> {
    await page.goto('/login')
    await expect(page.locator(FLOATING)).toHaveCount(0)
    await page.evaluate(token => {
      localStorage.setItem('tenon-locale', 'zh-CN')
      localStorage.setItem('authStorageMode', 'session')
      sessionStorage.setItem('accessToken', token)
      sessionStorage.setItem('loginStatus', 'true')
      localStorage.setItem('accessToken', token)
      localStorage.setItem('loginStatus', 'true')
    }, ACCESS_TOKEN)
  }

  test('保存个性化设置并跨刷新恢复，账号菜单入口随开关显隐', async ({ page }) => {
    await mockApis(page)
    await seedSession(page)

    await page.goto('/agent/settings')
    await expect(page.getByRole('button', { name: '个性化' })).toBeVisible()
    await page.getByRole('button', { name: '个性化' }).click()

    // 默认值回显：基础风格为「默认」，账号菜单入口开关为开。
    const baseStyle = page.locator('[name=base_style]')
    await expect(baseStyle).toHaveValue('default')
    await expect(page.locator('[name=show_dock]')).toBeChecked()

    // 修改并保存：风格、亲切程度、自定义指令与悬浮开关。
    await baseStyle.selectOption({ label: '专业可靠' })
    await page.locator('[name=warmth]').selectOption({ label: '增强' })
    await page.locator('[name=custom_instructions]').fill('回答时结合运维场景举例。')
    await page.locator('[name=show_dock]').uncheck()
    await expect(page.locator('[name=base_style]')).toHaveValue('professional')

    const putPromise = page.waitForRequest(request =>
      request.method() === 'PUT' && request.url().includes('/api/agent/user-preferences'),
    )
    await page.getByRole('button', { name: '保存', exact: true }).click()
    const put = await putPromise
    expect(put.postDataJSON()).toMatchObject({
      base_style: 'professional',
      warmth: 'enhanced',
      custom_instructions: '回答时结合运维场景举例。',
      show_dock: false,
    })

    // 刷新后真实页面从后端回读，设置不丢。
    await page.reload()
    await page.getByRole('button', { name: '个性化' }).click()
    await expect(page.locator('[name=base_style]')).toHaveValue('professional')
    await expect(page.locator('[name=warmth]')).toHaveValue('enhanced')
    await expect(page.locator('[name=show_dock]')).not.toBeChecked()

    await page.goto('/')
    await expect(page.locator(FLOATING)).toHaveCount(0)
    await page.locator('[data-test="user-info-menu-button"]').click()
    await expect(page.locator(DOCK_LAUNCHER)).toHaveCount(0)
    await page.goto('/agent/settings')
    await page.getByRole('button', { name: '个性化' }).click()
    await page.locator('[name=show_dock]').check()
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await expect(page.locator('[name=show_dock]')).toBeChecked()
    await page.goto('/')
    await expect(page.locator(FLOATING)).toBeVisible()
    await page.locator('[data-test="user-info-menu-button"]').click()
    await expect(page.locator(DOCK_LAUNCHER)).toBeVisible()
  })

  test('无 useAgent 权限看不到个性化入口，账号菜单入口也不渲染', async ({ page }) => {
    await mockApis(page)
    await page.route('**/api/users/me**', route => route.fulfill(apiJson({
      data: {
        id: 43,
        userName: 'persona-none',
        realName: 'No Agent',
        email: 'persona-none@example.test',
        enable2FA: false,
        isNewUser: false,
        permissions: ['setting.manage'],
      },
    })))
    await seedSession(page)

    await page.goto('/agent/settings')
    await expect(page.getByRole('button', { name: '个性化' })).toHaveCount(0)
    await page.goto('/')
    await expect(page.locator(FLOATING)).toHaveCount(0)
    await expect(page.locator(DOCK_LAUNCHER)).toHaveCount(0)
  })
})
