import { expect, test, type Page } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

/**
 * 图表暗色模式与中心文字排版验收。
 *
 * 上一轮迁移只断言了「画布有像素」，发现不了文字在深色背景上不可读、
 * 或环形图中心两行文字压在一起。这里直接对渲染结果取样：
 * 1) 环形图/仪表盘画布上必须存在明显亮于深色背景的文字像素；
 * 2) 中心主副文案的文本行包围盒不得重叠；
 * 3) 深浅两套主题各截一张图留档。
 */

test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 1440, height: 1000 } })

const ADMIN_PERMISSIONS = ['node.view', 'node.view_all', 'node.telemetry.read', 'node.process.read']

/** 只保留带环形图与仪表盘的两个模块，聚焦中心文字排版。 */
const MODULES_DEFINITION = [
  {
    moduleType: 'builtin.node_overview',
    source: 'node_manager',
    component: 'custom',
    entryFile: 'node_manager/NodeOverview',
    dataSourceKey: 'dashboard.overview',
    presentation: {
      title: '节点总览',
      description: '节点总数、在线状态和健康环形图。',
      icon: 'mdi-dns-outline',
      color: 'primary',
      category: 'node',
      defaultDisplayMode: 'custom',
      density: 'comfortable',
    },
    displayModes: [
      { mode: 'custom', label: '环图', icon: 'mdi-chart-donut' },
    ],
    layoutConstraints: { minW: 4, maxW: 8, minH: 3, maxH: 5, defaultW: 6, defaultH: 4 },
    dataConfigSchema: {
      fields: [
        { key: 'total', label: '节点总数', valueType: 'number' },
        { key: 'online', label: '在线', valueType: 'number' },
        { key: 'offline', label: '离线', valueType: 'number' },
        { key: 'warning', label: '告警', valueType: 'number' },
      ],
      defaultFields: ['total', 'online', 'offline', 'warning'],
    },
    props: {},
  },
  {
    moduleType: 'builtin.cluster_distribution',
    source: 'dashboard',
    component: 'custom',
    entryFile: 'system/DistributionChart',
    dataSourceKey: 'dashboard.cluster_distribution',
    presentation: {
      title: '集群分布',
      description: '节点在各集群的分布。',
      icon: 'mdi-chart-donut',
      color: 'primary',
      category: 'system',
      defaultDisplayMode: 'custom',
      density: 'comfortable',
    },
    displayModes: [
      { mode: 'custom', label: '环形', icon: 'mdi-chart-donut' },
    ],
    layoutConstraints: { minW: 4, maxW: 8, minH: 3, maxH: 6, defaultW: 4, defaultH: 5 },
    dataConfigSchema: {
      fields: [
        { key: 'name', label: '集群', valueType: 'text' },
        { key: 'count', label: '节点数', valueType: 'number' },
      ],
      defaultFields: ['name', 'count'],
    },
    props: {},
  },
]

/** 两个模块并排的首行布局。 */
const DEFAULT_LAYOUT = {
  version: 2,
  columns: 12,
  rows: 6,
  modules: [
    { id: 'mod-1', moduleType: 'builtin.node_overview', x: 0, y: 0, w: 6, h: 4, displayMode: 'custom', displayConfig: {}, dataConfig: {} },
    { id: 'mod-2', moduleType: 'builtin.cluster_distribution', x: 6, y: 0, w: 6, h: 4, displayMode: 'custom', displayConfig: {}, dataConfig: {} },
  ],
}

/** 两个模块的数据。 */
const MODULE_DATA = {
  'mod-1': {
    summary: {
      node_count: 9,
      node_online_count: 1,
      node_offline_count: 1,
      node_warning_count: 7,
      total: 9,
      online: 1,
      offline: 1,
      warning: 7,
    },
    items: [],
  },
  'mod-2': {
    summary: { total: 9 },
    items: [
      { name: '生产 GPU', count: 5 },
      { name: '边缘推理', count: 3 },
      { name: '未分组', count: 1 },
    ],
  },
}

/** 注入仪表盘所需 API。 */
async function setupDashboardApi(page: Page): Promise<void> {
  const activeConfig = { id: 1, name: '默认仪表盘', isActive: true, layout: DEFAULT_LAYOUT }

  await page.route('**/api/dashboard/configs**', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/data')) {
      return route.fulfill(apiData({
        configId: activeConfig.id,
        refreshedAt: '2026-11-08T01:00:00Z',
        modules: MODULE_DATA,
      }))
    }
    return route.fulfill(apiData({
      configs: [activeConfig],
      activeConfig,
      modules: MODULES_DEFINITION,
      dataSources: [],
      defaultLayout: DEFAULT_LAYOUT,
      maxConfigs: 3,
    }))
  })
  await page.route('**/api/dashboard/stream**', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: '',
  }))
  await page.route('**/api/auth/ws-ticket**', route => route.fulfill(apiData({ ticket: 'dash-ticket', expires: 30 })))
}

/**
 * 通过界面切换主题。
 *
 * @param page Playwright 页面。
 * @param dark 目标是否为暗色。
 */
async function switchTheme(page: Page, dark: boolean): Promise<void> {
  const current = await page.evaluate(() => document.querySelector('.v-application')?.classList.contains('v-theme--dark') ?? false)
  if (current === dark) return
  // 主题首选项现在位于账户菜单内，必须通过真实菜单选择。
  await page.locator('[data-test="user-info-menu-button"]').click()
  await page.locator('[data-test="user-info-menu-list"] [data-test="header-theme-action"]').click()
  await page.locator(`[data-test="theme-option-${dark ? 'dark' : 'light'}"]`).click()
  // 等到 .v-application 上的主题类真正切换完成。
  await expect
    .poll(
      () => page.evaluate(() => document.querySelector('.v-application')?.classList.contains('v-theme--dark') ?? false),
      { timeout: 10000 },
    )
    .toBe(dark)
  await page.waitForTimeout(600)
}

/**
 * 统计画布上明显亮于背景的像素数量，用于判断文字/图形是否可见。
 *
 * @param page Playwright 页面。
 * @param index 画布序号。
 * @param threshold 亮度阈值。
 * @returns 可见像素数量。
 */
async function visiblePixels(page: Page, index: number, threshold = 90): Promise<number> {
  return page.evaluate(({ canvasIndex, luminanceThreshold }) => {
    const canvas = document.querySelectorAll('.echart canvas')[canvasIndex] as HTMLCanvasElement | undefined
    if (!canvas) return -1
    const context = canvas.getContext('2d')
    if (!context) return -1
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let visible = 0
    for (let offset = 0; offset < data.length; offset += 4) {
      if (data[offset + 3] < 8) continue
      const luminance = 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2]
      if (luminance > luminanceThreshold) visible += 1
    }
    return visible
  }, { canvasIndex: index, luminanceThreshold: threshold })
}

/**
 * 统计画布中心区域的墨迹行高度分布。
 *
 * 两行分离时会出现「高行（主数值）+ 矮行（说明）」两个独立墨迹带；
 * 两行叠在一起则只会有一个墨迹带。这是区分排版是否正确的可靠判据。
 *
 * @param page Playwright 页面。
 * @param index 画布序号。
 * @returns 墨迹带列表与最大单行横向墨迹段数。
 */
async function centerInkBands(page: Page, index: number): Promise<{
  bands: { top: number; bottom: number; height: number }[]
  inkPixels: number
}> {
  return page.evaluate(canvasIndex => {
    const canvas = document.querySelectorAll('.echart canvas')[canvasIndex] as HTMLCanvasElement | undefined
    if (!canvas) return { bands: [], inkPixels: 0 }
    const context = canvas.getContext('2d')
    if (!context) return { bands: [], inkPixels: 0 }
    const { width, height } = canvas
    const { data } = context.getImageData(0, 0, width, height)
    // 中心 40% 宽 / 60% 高：避开环本体，只留内圈文字区域。
    const x0 = Math.floor(width * 0.3)
    const x1 = Math.floor(width * 0.7)
    const y0 = Math.floor(height * 0.2)
    const y1 = Math.floor(height * 0.8)

    const rowInk: boolean[] = []
    let inkPixels = 0
    for (let y = y0; y < y1; y += 1) {
      let ink = false
      for (let x = x0; x < x1; x += 1) {
        const offset = (y * width + x) * 4
        if (data[offset + 3] < 8) continue
        const luminance = 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2]
        if (luminance > 90) { ink = true; inkPixels += 1 }
      }
      rowInk.push(ink)
    }

    const bands: { top: number; bottom: number; height: number }[] = []
    let start = -1
    rowInk.forEach((ink, offset) => {
      if (ink && start < 0) start = offset
      if (!ink && start >= 0) {
        bands.push({ top: start + y0, bottom: offset - 1 + y0, height: offset - start })
        start = -1
      }
    })
    if (start >= 0) bands.push({ top: start + y0, bottom: rowInk.length - 1 + y0, height: rowInk.length - start })
    return { bands: bands.filter(band => band.height >= 3), inkPixels }
  }, index)
}

test.beforeEach(async ({ page }) => {
  await loginThroughUi(page, {
    user: {
      id: 51,
      userName: 'theme-admin',
      realName: '主题验收管理员',
      email: 'theme-admin@example.test',
      permissions: ADMIN_PERMISSIONS,
    },
    redirectTo: '/',
  })
  await setupDashboardApi(page)
  await page.goto('/')
  await expect(page.locator('.dashboard-module-frame')).toHaveCount(2, { timeout: 20000 })
  await expect.poll(
    () => page.evaluate(() => document.querySelectorAll('.echart canvas').length),
    { timeout: 20000 },
  ).toBeGreaterThanOrEqual(2)
})

test('暗色模式下环形图与仪表盘中心文字可读', async ({ page }) => {
  await switchTheme(page, true)

  for (const index of [0, 1]) {
    // 深色背景（#252629 附近亮度约 37）上必须有足够多的高亮像素。
    const visible = await visiblePixels(page, index)
    expect(visible, `画布 ${index} 未见文字或图形内容`).toBeGreaterThan(40)
  }

  await page.screenshot({ path: 'test-results/charts-dark.png' })
})

test('浅色模式下中心文字同样可读', async ({ page }) => {
  await switchTheme(page, false)

  for (const index of [0, 1]) {
    // 浅色背景上文字是深色，因此改统计「明显暗于背景」的像素。
    const ink = await page.evaluate(canvasIndex => {
      const canvas = document.querySelectorAll('.echart canvas')[canvasIndex] as HTMLCanvasElement | undefined
      if (!canvas) return -1
      const context = canvas.getContext('2d')
      if (!context) return -1
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      let dark = 0
      for (let offset = 0; offset < data.length; offset += 4) {
        if (data[offset + 3] < 8) continue
        const luminance = 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2]
        if (luminance < 120) dark += 1
      }
      return dark
    }, index)
    expect(ink, `画布 ${index} 未见文字或图形内容`).toBeGreaterThan(40)
  }

  await page.screenshot({ path: 'test-results/charts-light.png' })
})

test('环形图与仪表盘中心的主副文案在暗色下各自成行且可读', async ({ page }) => {
  await switchTheme(page, true)

  for (const index of [0, 1]) {
    const label = `画布 ${index}`
    const { bands, inkPixels } = await centerInkBands(page, index)

    // 中心区域必须真的有文字。
    expect(inkPixels, `${label} 中心无文字`).toBeGreaterThan(60)

    // 主数值与说明是两行独立文案：应观察到至少两个墨迹带，且带间有真实间隙。
    // 若两行叠在一起，只会看到单个更厚的墨迹带。
    expect(bands.length, `${label} 中心文案未分成两行：${JSON.stringify(bands)}`).toBeGreaterThanOrEqual(2)
    for (let offset = 1; offset < bands.length; offset += 1) {
      expect(
        bands[offset].top,
        `${label} 第 ${offset} 行紧贴上一行（可能重叠）：${JSON.stringify(bands)}`,
      ).toBeGreaterThan(bands[offset - 1].bottom)
    }
  }

  await page.screenshot({ path: 'test-results/charts-dark-center.png' })
})

test('环形图与仪表盘的中心文案垂直居中', async ({ page }) => {
  await switchTheme(page, true)

  for (const index of [0, 1]) {
    const label = `画布 ${index}`
    const { bands } = await centerInkBands(page, index)
    expect(bands.length, `${label} 未检测到文案`).toBeGreaterThanOrEqual(2)

    // 文字整体（首行顶边到末行底边）的视觉中心必须贴近画布中心。
    // 上一轮实现把文案压在圆心下方约 15px，靠这条断言才能拦住。
    const geometry = await page.evaluate(canvasIndex => {
      const canvas = document.querySelectorAll('.echart canvas')[canvasIndex] as HTMLCanvasElement | undefined
      return canvas ? { width: canvas.width, height: canvas.height } : null
    }, index)
    expect(geometry, `${label} 画布不存在`).not.toBeNull()

    const textTop = bands[0].top
    const textBottom = bands[bands.length - 1].bottom
    const textCenter = (textTop + textBottom) / 2
    const canvasCenter = (geometry as { height: number }).height / 2
    const offset = textCenter - canvasCenter

    // 允许 4px 的排版误差（不同字号行高取整会造成 1-2px 偏差）。
    expect(
      Math.abs(offset),
      `${label} 中心文案未垂直居中：文字中心 ${textCenter.toFixed(1)}，画布中心 ${canvasCenter}，偏移 ${offset.toFixed(1)}px`,
    ).toBeLessThanOrEqual(4)
  }
})
