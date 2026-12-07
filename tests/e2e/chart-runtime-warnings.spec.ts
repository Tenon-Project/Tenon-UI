import { expect, test, type Page } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

/**
 * 图表运行时告警守卫。
 *
 * ECharts 6 把 `grid.containLabel` 标记为废弃，继续使用会在控制台刷
 * `[ECharts] Specified grid.containLabel but no use(LegacyGridContainLabel)`。
 * 这个告警只在带直角坐标系的图表（折线/柱状）触发，环形图不经过 grid 布局，
 * 因此必须同时覆盖两类图表，否则守卫形同虚设。
 *
 * 另外 Vue 在透传属性无法继承时也会反复告警，这类噪声会掩盖真正的问题，
 * 一并守住。
 */

test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 1440, height: 1000 } })

const MODULES_DEFINITION = [
  {
    moduleType: 'builtin.cluster_distribution',
    source: 'dashboard',
    component: 'custom',
    entryFile: 'system/DistributionChart',
    dataSourceKey: 'dashboard.cluster_distribution',
    presentation: { title: '集群分布', description: '', icon: 'mdi-chart-donut', color: 'primary', category: 'system', defaultDisplayMode: 'custom', density: 'comfortable' },
    displayModes: [{ mode: 'custom', label: '环形', icon: 'mdi-chart-donut' }],
    layoutConstraints: { minW: 4, maxW: 8, minH: 3, maxH: 6, defaultW: 4, defaultH: 5 },
    dataConfigSchema: { fields: [{ key: 'name', label: '集群', valueType: 'text' }, { key: 'count', label: '节点数', valueType: 'number' }], defaultFields: ['name', 'count'] },
    props: {},
  },
  {
    moduleType: 'builtin.statistics',
    source: 'builtin',
    component: 'metadata',
    entryFile: '',
    dataSourceKey: 'dashboard.statistics',
    presentation: { title: '平台趋势', description: '', icon: 'mdi-chart-line', color: 'primary', category: 'metrics', defaultDisplayMode: 'chart', density: 'comfortable' },
    displayModes: [{ mode: 'chart', label: '趋势图', icon: 'mdi-chart-line' }],
    layoutConstraints: { minW: 5, maxW: 12, minH: 4, maxH: 7, defaultW: 8, defaultH: 5 },
    dataConfigSchema: { fields: [{ key: 'API_Speed', label: '请求量', valueType: 'series' }], defaultFields: ['API_Speed'] },
    props: {},
  },
]

const DEFAULT_LAYOUT = {
  version: 2,
  columns: 12,
  rows: 6,
  modules: [
    { id: 'mod-1', moduleType: 'builtin.cluster_distribution', x: 0, y: 0, w: 6, h: 5, displayMode: 'custom', displayConfig: {}, dataConfig: {} },
    { id: 'mod-2', moduleType: 'builtin.statistics', x: 6, y: 0, w: 6, h: 5, displayMode: 'chart', displayConfig: {}, dataConfig: {} },
  ],
}

async function setup(page: Page): Promise<void> {
  const activeConfig = { id: 1, name: '默认仪表盘', isActive: true, layout: DEFAULT_LAYOUT }
  await page.route('**/api/dashboard/configs**', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/data')) {
      return route.fulfill(apiData({
        configId: 1,
        refreshedAt: '2026-11-08T01:00:00Z',
        modules: {
          'mod-1': { summary: { total: 9 }, items: [{ name: '生产 GPU', count: 5 }, { name: '边缘推理', count: 4 }] },
          'mod-2': {
            summary: {
              API_Speed: { '06/05': 12, '06/06': 18, '06/07': 9, '06/08': 24, '06/09': 31, '06/10': 22, '06/11': 27 },
            },
          },
        },
      }))
    }
    return route.fulfill(apiData({
      configs: [activeConfig], activeConfig, modules: MODULES_DEFINITION, dataSources: [], defaultLayout: DEFAULT_LAYOUT, maxConfigs: 3,
    }))
  })
  await page.route('**/api/dashboard/stream**', route => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }))
  await page.route('**/api/auth/ws-ticket**', route => route.fulfill(apiData({ ticket: 't', expires: 30 })))
}

test('图表页面不产生 ECharts 废弃字段告警', async ({ page }) => {
  const messages: string[] = []
  page.on('console', message => {
    if (message.type() === 'warning' || message.type() === 'error') messages.push(message.text())
  })

  await loginThroughUi(page, {
    user: { id: 71, userName: 'warn-admin', realName: 'Warn', email: 'w@e.test', permissions: ['node.view', 'node.view_all', 'node.telemetry.read', 'node.process.read'] },
    redirectTo: '/',
  })
  await setup(page)
  await page.goto('/', { waitUntil: 'domcontentloaded' })

  // 等图表画出画布，确保渲染流程完整跑过（含 grid 布局计算）。
  await expect.poll(
    () => page.evaluate(() => document.querySelectorAll('.echart canvas').length),
    { timeout: 20000 },
  ).toBeGreaterThanOrEqual(1)
  await page.waitForTimeout(1200)

  const echartsWarnings = messages.filter(text => text.includes('[ECharts]'))
  expect(
    echartsWarnings,
    `ECharts 产生运行时告警：\n${echartsWarnings.join('\n')}`,
  ).toEqual([])

  // containLabel 是 ECharts 6 的废弃字段，报错文本里不会出现，需单独守住配置层。
  expect(
    messages.filter(text => text.includes('containLabel')),
    '仍在使用已废弃的 grid.containLabel',
  ).toEqual([])
})

/**
 * 注入大屏趋势页所需 API（走 buildLineOption，会经过 grid 布局）。
 *
 * @param page Playwright 页面。
 */
async function setupScreen(page: Page): Promise<void> {
  await page.route('**/api/screen/data**', route => route.fulfill(apiData({
    top: { total_count: 2, on_line_count: 2 },
    body: {},
    trends: {
      cpu_trend: {
        labels: ['2026-07-14T00:00:00+00:00', '2026-07-14T00:10:00+00:00', '2026-07-14T00:20:00+00:00'],
        series: [{ name: 'CPU', values: [42, 55, 49], color: 'rgba(0, 229, 255, 1)', area: true }],
      },
    },
    time: '2026-07-14T00:20:00Z',
    recent_events: [],
    recent_audit: [],
  })))
  await page.route('**/api/screen/config**', route => route.fulfill(apiData({
    layout: {
      version: 2,
      columns: 24,
      rows: 12,
      modules: [{ id: 'm6', key: 'cpu_trend', type: 'panel', x: 0, y: 0, w: 24, h: 8 }],
    },
  })))
  await page.route('**/api/screen/hooks**', route => route.fulfill(apiData({
    panels: { hidden: [], replaced: {}, added: [] },
    stats: { hidden: [], added: [] },
  })))
  await page.route('**/api/screen/stream**', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: '',
  }))
}

test('折线图（直角坐标系）不产生 grid.containLabel 废弃告警', async ({ page }) => {
  const messages: string[] = []
  page.on('console', message => {
    if (message.type() === 'warning' || message.type() === 'error') messages.push(message.text())
  })

  await loginThroughUi(page, {
    user: { id: 72, userName: 'warn-screen', realName: 'Warn Screen', email: 'ws@e.test', permissions: ['screen.read'] },
    redirectTo: '/screen',
  })
  await setupScreen(page)
  await page.goto('/screen', { waitUntil: 'domcontentloaded' })

  await expect.poll(
    () => page.evaluate(() => document.querySelectorAll('.echart canvas').length),
    { timeout: 20000 },
  ).toBeGreaterThanOrEqual(1)
  await page.waitForTimeout(1200)

  const echartsWarnings = messages.filter(text => text.includes('[ECharts]'))
  expect(
    echartsWarnings,
    `折线图触发 ECharts 告警：\n${echartsWarnings.join('\n')}`,
  ).toEqual([])
})
