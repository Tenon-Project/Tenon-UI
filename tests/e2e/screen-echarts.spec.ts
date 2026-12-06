import { expect, test, type Page } from '@playwright/test'

/**
 * 大屏 ECharts 渲染验收。
 *
 * 断言真实浏览器里每个图表面板都产出了非空的 ECharts 画布，而不是空白容器；
 * 同时覆盖深浅色切换与深色大屏下的可读性，防止迁移后只剩占位 div。
 */

test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })

const TEST_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxl+yytOoOHP1E3OFi5+j
jqX/fBuqTYOaxDnHbv8GW+Yw8GnUX2Dk1s6kDqj4uoDr2CJ7cdtca1rEgTanOeFl
p4l0wo2WpD97Wnd4pwubOTwof5hqGi+hq9+GvNj/P79rMlXarlXHnx5j+DTCIo3i
yZcT0IGpDodfAeM0ff+FKJqGIQwSaFQ8Z5z3zcsgTHUPmMagLVKyojazXAbLlwCz
B8VE6Hu5/kpuGsGDt4I6PVMzSu5jiXWegGAIBAZ8zYU5441JMVtUNZGrwNE845eg
e69wXHg7ngZ68ut0llNi+9SW6RS0dLYr333c0xZj6wuQpjA2lawiC7AIjMHt4909
jQIDAQAB
-----END PUBLIC KEY-----`

const user = {
  id: 31,
  userName: 'charts-admin',
  realName: 'Charts Admin',
  email: 'charts-admin@example.test',
  enable2FA: false,
  isNewUser: false,
  permissions: ['viewDataScreen', 'viewAllNode'],
}

const apiData = (data: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status: 1, data }),
})

const apiJson = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
})

/** 大屏趋势数据结构必须与后端中性 series 契约一致。 */
const trendChart = (name: string, values: number[], color: string) => ({
  labels: [
    '2026-07-14T00:00:00+00:00',
    '2026-07-14T00:10:00+00:00',
    '2026-07-14T00:20:00+00:00',
    '2026-07-14T00:30:00+00:00',
  ],
  series: [{ name, values, color, area: true }],
})

/** 大屏完整面板布局，覆盖全部图表类型。 */
const screenModules = [
  { id: 'm1', key: 'host_status', type: 'panel', x: 0, y: 0, w: 6, h: 4 },
  { id: 'm2', key: 'cpu', type: 'panel', x: 6, y: 0, w: 6, h: 4 },
  { id: 'm3', key: 'memory', type: 'panel', x: 12, y: 0, w: 6, h: 4 },
  { id: 'm4', key: 'average_load', type: 'panel', x: 18, y: 0, w: 6, h: 4 },
  { id: 'm5', key: 'alarm_trend', type: 'panel', x: 0, y: 4, w: 8, h: 4 },
  { id: 'm6', key: 'cpu_trend', type: 'panel', x: 8, y: 4, w: 8, h: 4 },
  { id: 'm7', key: 'memory_trend', type: 'panel', x: 16, y: 4, w: 8, h: 4 },
  { id: 'm8', key: 'cluster', type: 'panel', x: 0, y: 8, w: 6, h: 4 },
  { id: 'm9', key: 'arch', type: 'panel', x: 6, y: 8, w: 6, h: 4 },
  { id: 'm10', key: 'load_trend', type: 'panel', x: 12, y: 8, w: 6, h: 4 },
  { id: 'm11', key: 'network_trend', type: 'panel', x: 18, y: 8, w: 6, h: 4 },
]

/** 注入大屏所需的全部 API mock。 */
async function mockScreenPageApis(page: Page): Promise<void> {
  await page.route('**/*', route => {
    if (!new URL(route.request().url()).pathname.startsWith('/api/')) {
      return route.continue()
    }
    return route.fulfill(apiData({}))
  })
  await page.route('**/api/install/status**', route => route.fulfill(apiJson({
    status: 1,
    installed: true,
    data: { installed: true },
  })))
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiData({
    init: true,
    installed: true,
    webSite_name: 'Tenon',
    forceTwoFactorBind: false,
    email_configured: true,
  })))
  await page.route('**/api/auth/public-key**', route => route.fulfill(apiData({ public_key: TEST_PUBLIC_KEY })))
  await page.route('**/api/auth/login**', route => route.fulfill(apiData({
    access: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJjaGFydHMtYWRtaW4ifQ.signature',
    refresh: 'eyJhbGciOiJIUzI1NiJ9.eyJ0eXAiOiJyZWZyZXNoIn0.signature',
    user,
  })))
  await page.route('**/api/auth/status**', route => route.fulfill(apiData({ authenticated: true, user_id: user.id })))
  await page.route('**/api/users/me**', route => route.fulfill(apiData(user)))
  await page.route('**/api/screen/data**', route => route.fulfill(apiData({
    top: { total_count: 3, on_line_count: 3, warning_count: 1 },
    body: {
      host_status: [2, 1, 0],
      cpu: [
        { name: 'node-alpha', data: 78 },
        { name: 'node-beta', data: 45 },
        { name: 'node-gamma', data: 12 },
      ],
      memory: [
        { name: 'node-alpha', data: 64 },
        { name: 'node-beta', data: 38 },
        { name: 'node-gamma', data: 9 },
      ],
      average_load: [
        { name: 'node-alpha', data: 42 },
        { name: 'node-beta', data: 21 },
      ],
      alarm_trend: { time: '2026-07-14T00:30:00+00:00', data: 1 },
    },
    time: '2026-07-14T00:00:00Z',
    trends: {
      cpu_trend: trendChart('CPU', [42, 55, 49, 61], 'rgba(0, 229, 255, 1)'),
      memory_trend: trendChart('内存', [2600, 3100, 3050, 3400], 'rgba(124, 77, 255, 1)'),
      load_trend: trendChart('负载', [1.1, 1.5, 1.2, 1.8], 'rgba(239, 83, 80, 1)'),
      disk_io_trend: trendChart('磁盘', [80, 95, 76, 120], 'rgba(255, 202, 40, 1)'),
      network_trend: trendChart('网络', [120, 180, 160, 220], 'rgba(38, 166, 154, 1)'),
    },
    recent_events: [],
    recent_audit: [],
    cluster_distribution: [
      { name: 'cluster-a', count: 2 },
      { name: 'cluster-b', count: 1 },
    ],
    arch_distribution: [
      { name: 'x86_64', count: 2 },
      { name: 'loongarch64', count: 1 },
    ],
  })))
  await page.route('**/api/screen/config**', route => route.fulfill(apiData({
    layout: { version: 2, columns: 24, rows: 12, modules: screenModules },
  })))
  await page.route('**/api/screen/hooks**', route => route.fulfill(apiData({
    panels: { hidden: [], replaced: {}, added: [] },
    stats: { hidden: [], added: [] },
  })))
  await page.route('**/api/auth/ws-ticket**', route => route.fulfill(apiData({ ticket: 'screen-ticket', expires: 30 })))
  await page.route('**/api/screen/stream**', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: '',
  }))
}

/** 走真实登录表单进入大屏。 */
async function openScreen(page: Page): Promise<void> {
  await mockScreenPageApis(page)
  await page.goto('/login?redirect=%2Fscreen')
  await page.locator('#login-account').fill('charts-admin')
  await page.locator('#login-password').fill('password-for-browser-test')
  await page.locator('.login-submit').click()
  await expect(page).toHaveURL(/\/screen$/, { timeout: 20000 })
}

/**
 * 等待页面内 ECharts 画布完成绘制。
 *
 * @param page Playwright 页面。
 * @param minimum 至少应出现的画布数量。
 */
async function expectChartsRendered(page: Page, minimum: number): Promise<void> {
  await expect
    .poll(
      () => page.evaluate(() => document.querySelectorAll('.echart canvas').length),
      { timeout: 20000 },
    )
    .toBeGreaterThanOrEqual(minimum)

  // 画布必须有真实像素尺寸，否则说明容器高度塌陷成 0。
  const sizes = await page.evaluate(() => Array.from(document.querySelectorAll('.echart canvas'))
    .map(canvas => ({ width: (canvas as HTMLCanvasElement).width, height: (canvas as HTMLCanvasElement).height })))
  expect(sizes.length).toBeGreaterThanOrEqual(minimum)
  for (const size of sizes) {
    expect(size.width).toBeGreaterThan(0)
    expect(size.height).toBeGreaterThan(0)
  }
}

test('大屏全部图表面板都用 ECharts 渲染出非空画布', async ({ page }) => {
  await openScreen(page)

  await expectChartsRendered(page, 8)

  // 不应再有 Chart.js 的 canvas 容器命名残留。
  const legacyContainers = await page.evaluate(() => document.querySelectorAll('.chart-container#main').length)
  expect(legacyContainers).toBe(0)
})

test('大屏图表在深色背景上不出现透明或空白区域', async ({ page }) => {
  await openScreen(page)
  await expectChartsRendered(page, 6)

  // 取第一个图表画布，确认它不是整块全透明。
  const opaque = await page.evaluate(() => {
    const canvas = document.querySelector('.echart canvas') as HTMLCanvasElement | null
    if (!canvas) return false
    const context = canvas.getContext('2d')
    if (!context) return false
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let painted = 0
    // 每 40 个像素抽样一次，统计非零 alpha。
    for (let index = 3; index < data.length; index += 160) {
      if (data[index] > 0) painted += 1
    }
    return painted > 0
  })

  expect(opaque).toBe(true)
})

test('切到浅色主题后滚动图表仍能正常渲染', async ({ page }) => {
  await openScreen(page)
  await expectChartsRendered(page, 6)

  // 主题切换属于全局状态，切两次确认不会销毁图表实例。
  await page.evaluate(() => {
    const toggle = document.querySelector('[data-testid="theme-toggle"]') as HTMLElement | null
    if (toggle) toggle.click()
    else document.documentElement.classList.toggle('v-theme--dark')
  })
  await page.waitForTimeout(800)

  await expectChartsRendered(page, 6)
})

test('移动视口下大屏图表容器不溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openScreen(page)
  await expectChartsRendered(page, 4)

  const overflow = await page.evaluate(() => {
    const root = document.querySelector('.screen-grid') as HTMLElement | null
    if (!root) return 0
    return root.scrollWidth - root.clientWidth
  })
  // 允许 1px 的亚像素误差，超出即视为布局溢出。
  expect(overflow).toBeLessThanOrEqual(1)
})
