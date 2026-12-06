import { expect, type Page, test } from '@playwright/test'

/**
 * 插件配置弹窗字段布局回归。
 *
 * 历史缺陷：`.plugin-config-form` 没有任何字段间距，Vuetify outlined 输入框的
 * 浮动标签向上溢出约 9px，直接压住上一字段的说明文字（hint），造成文字重叠。
 * 本用例在真实浏览器中逐个字段测量几何关系：任何一对相邻字段都不得重叠，
 * 且标签、说明文字必须落在各自字段的纵向区间内。
 */

const ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwbHVnaW4tY29uZmlnLWUyZSJ9.signature'

type Rect = { x: number; y: number; width: number; height: number }

function apiJson(payload: unknown): { status: number; contentType: string; body: string } {
  return { status: 200, contentType: 'application/json', body: JSON.stringify(payload) }
}

function apiData(data: unknown): { status: number; contentType: string; body: string } {
  return apiJson({ status: 1, data })
}

/** 夹具 schema 与真实插件配置结构一致：开关 + 两个带长说明的文本框。 */
const configSchema = {
  enabled: {
    data_type: 'bool',
    value: true,
    ui: { label: '启用 OpenAI-compatible LLM', hint: '是否允许此连接器参与 LLM 构建。', order: 10, component: 'switch' },
  },
  base_url: {
    data_type: 'str',
    value: 'http://192.168.100.10:9292/v1',
    ui: { label: 'OpenAI API 地址', hint: 'OpenAI-compatible API 根地址，例如 https://api.openai.com/v1 或内网兼容服务地址。', order: 20, component: 'text' },
  },
  api_key: {
    data_type: 'secret',
    value: '',
    ui: { label: 'OpenAI API 密钥', hint: 'OpenAI-compatible API access key。', order: 30, component: 'password' },
  },
}

const pluginSummary = {
  id: 'example-llm-openai',
  name: 'OpenAI-Compatible LLM 连接器',
  version: '1.0.0',
  status: 'enabled',
  desired_status: 'enabled',
  loaded: true,
  sandbox_disabled: false,
  description: 'LLM 连接器插件。',
  config_entry: null,
  settings: [{ key: 'enabled' }, { key: 'base_url' }, { key: 'api_key' }],
  lifecycle: { enabled_dependents: [] },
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
      userName: 'plugin-config-e2e',
      realName: 'Plugin Config E2E',
      email: 'plugin-config-e2e@example.test',
      enable2FA: false,
      isNewUser: false,
      permissions: ['managePlugins'],
    },
  })))
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiJson({
    status: 1,
    data: { init: true, installed: true, webSite_name: 'Tenon', forceTwoFactorBind: false, email_configured: true },
  })))
  await page.route('**/api/plugins/', route => route.fulfill(apiData([pluginSummary])))
  await page.route('**/api/plugins/example-llm-openai/config', route => route.fulfill(apiData({
    schema: configSchema,
    values: { enabled: true, base_url: 'http://192.168.100.10:9292/v1', api_key: '' },
    entry: null,
  })))
  await page.route('**/api/plugins/example-llm-openai', route => route.fulfill(apiData(pluginSummary)))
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

async function openConfigDialog(page: Page): Promise<void> {
  await page.goto('/plugins')
  await page.locator('.plugin-list__item').filter({ hasText: 'OpenAI-Compatible LLM 连接器' }).click()
  await expect(page.locator('.plugin-detail__actions')).toBeVisible()
  await page.getByRole('button', { name: '配置' }).click()
  await expect(page.locator('.plugin-config-form')).toBeVisible()
}

type FieldGeometry = {
  index: number
  field: Rect
  /** 字段内部所有可见文本（浮动标签、行内标签、说明文字） */
  texts: Array<{ text: string; rect: Rect }>
}

async function measureFields(page: Page): Promise<FieldGeometry[]> {
  return page.locator('.plugin-config-form__field').evaluateAll(nodes => {
    const toRect = (element: Element): { x: number; y: number; width: number; height: number } => {
      const r = element.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    return nodes.map((node, index) => {
      const texts: Array<{ text: string; rect: { x: number; y: number; width: number; height: number } }> = []
      for (const selector of ['.v-field-label', '.v-messages__message']) {
        for (const element of node.querySelectorAll(selector)) {
          const text = (element.textContent || '').trim()
          if (!text) continue
          const rect = toRect(element)
          // 只统计真正渲染出尺寸的文本
          if (rect.width <= 0 || rect.height <= 0) continue
          texts.push({ text, rect })
        }
      }
      return { index, field: toRect(node), texts }
    })
  })
}

function assertNoVerticalOverlap(fields: FieldGeometry[]): void {
  expect(fields.length, '配置表单应至少渲染两个字段').toBeGreaterThanOrEqual(2)
  for (let i = 1; i < fields.length; i += 1) {
    const previous = fields[i - 1]
    const current = fields[i]
    const previousBottom = previous.field.y + previous.field.height
    // 相邻字段的包围盒不得重叠
    expect(
      current.field.y,
      `第 ${i + 1} 个字段（y=${current.field.y.toFixed(1)}）与第 ${i} 个字段（bottom=${previousBottom.toFixed(1)}）纵向重叠`,
    ).toBeGreaterThanOrEqual(previousBottom - 1)

    // 当前字段的浮动标签常常向上溢出自身包围盒，必须落在上一字段之下
    for (const item of current.texts) {
      expect(
        item.rect.y,
        `第 ${i + 1} 个字段的文本「${item.text}」压住了第 ${i} 个字段（文本 top=${item.rect.y.toFixed(1)}，上一字段 bottom=${previousBottom.toFixed(1)}）`,
      ).toBeGreaterThanOrEqual(previousBottom - 1)
    }
  }
}

const viewports = [
  { name: '桌面', width: 1440, height: 900 },
  { name: '窄屏', width: 900, height: 900 },
  { name: '移动端', width: 390, height: 844 },
]

for (const viewport of viewports) {
  test(`插件配置弹窗字段在 ${viewport.name} 下不重叠`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await mockApis(page)
    await seedSession(page)
    await openConfigDialog(page)

    const fields = await measureFields(page)
    assertNoVerticalOverlap(fields)

    // 每个字段的说明文字必须完整可见（不被裁切）
    for (const item of fields) {
      expect(item.texts.length, `第 ${item.index + 1} 个字段应渲染出标签`).toBeGreaterThan(0)
      for (const text of item.texts) {
        expect(text.rect.height, `文本「${text.text}」高度为 0，说明被裁切`).toBeGreaterThan(0)
      }
    }
  })
}
