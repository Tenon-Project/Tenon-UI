import { expect, test } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { apiData, loginThroughUi } from './support/auth'

const dist = process.env.TENON_UPS_TEST_DIST || resolve(__dirname, '../../../src/plugins/ups/ups-core/frontend/dist')
const manifestPath = resolve(dist, 'frontend-manifest.json')

test('UPS 已预编译页面保留完整状态、数值和操作列', async ({ page }, testInfo) => {
  test.skip(!existsSync(manifestPath), '运行宿主插件预编译器后执行 UPS 视觉验收')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const pluginComponent = {
    component_type: 'page', component_name: 'UpsPage', plugin_name: 'UPS 电源', plugin_id: 'ups-core',
    entry_file: 'UpsPage.vue', route_path: '/plugins/ups-core/page', menu_title: 'UPS 电源',
    frontend_dependencies: ['vue'], required_permission: 'plugin.ups-core.view',
    frontend_build_hash: manifest.build_hash, props: { apiBase: '/api/plugins/ups-core' },
  }
  // 模拟已授权插件与设备；所有浏览器请求只访问本地 fixture。
  await loginThroughUi(page, {
    user: { id: 42, userName: 'ups-fixture', realName: 'UPS 验收', email: 'ups@example.test',
      permissions: ['plugin.ups-core.view', 'plugin.ups-core.operate'] },
    redirectTo: '/',
  })
  await page.route('**/api/plugins/ups-core/frontend**', route => route.fulfill(apiData([pluginComponent])))
  await page.route('**/api/plugins/ups-core/frontend/manifest**', route => route.fulfill(apiData({
    ...manifest, prebuilt: true, production_strict: true,
  })))
  await page.route('**/api/plugins/ups-core/static/dist/**', route => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.split('/static/dist/')[1] || '')
    if (!Object.prototype.hasOwnProperty.call(manifest.files, rel)) return route.fulfill({ status: 404 })
    return route.fulfill({ body: readFileSync(resolve(dist, rel)), contentType: 'text/plain' })
  })
  await page.route('**/api/plugins/ups-core/devices**', route => route.fulfill(apiData({
    items: [
      { id: 'ups-a', name: '山特 UPS', mfr: 'Santak', summaryStatus: 'online', accessPoint: '主机直连 · blazer_ser:/dev/ttyUSB1',
        connectionState: 'connected', powerSource: 'mains', batteryCharge: 100, upsLoad: 8,
        upsTemperature: 25, healthScore: 100, suppliedNodeCount: 0 },
      { id: 'ups-b', name: 'Huawei UPS2000G', mfr: 'Huawei', model: 'UPS2000G', summaryStatus: 'charging',
        accessPoint: '主机直连 · huawei-ups2000:/dev/ttyUSB0', connectionState: 'connected',
        powerSource: 'mains', batteryCharge: 100, upsLoad: 45, batteryRuntimeSeconds: 802,
        healthScore: 100, suppliedNodeCount: 1 },
    ],
    summary: { total: 2, onBatteryCount: 0, alertCount: 0, affectedNodeCount: 0 },
  })))
  await page.route('**/api/plugins/ups-core/nodes**', route => route.fulfill(apiData({ items: [] })))
  await page.route('**/api/plugins/ups-core/vendors**', route => route.fulfill(apiData({ items: [] })))
  await page.route('**/api/plugins/ups-core/streams/status/ticket**', route => route.fulfill(apiData({})))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/plugins/ups-core/page')
  const table = page.locator('.ups-device-table')
  const rows = table.locator('tbody tr')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('市电在线')
  await expect(rows.first()).toContainText('25.0°C')
  await expect(rows.last()).toContainText('13m 22s')
  const desktopActions = await rows.first().evaluate(row => {
    const wrapper = row.closest('.v-table__wrapper')!
    const lastAction = row.querySelector('td:last-child button:last-child')!
    return lastAction.getBoundingClientRect().right <= wrapper.getBoundingClientRect().right
  })
  expect(desktopActions).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('ups-desktop.png'), animations: 'disabled' })
  await page.setViewportSize({ width: 720, height: 900 })
  const measurements = await rows.first().evaluate(row => {
    const cells = row.querySelectorAll('td')
    const actions = Array.from(cells[10]!.querySelectorAll('button')).map(el => el.getBoundingClientRect().y)
    const wrapper = row.closest('.v-table__wrapper')!
    return {
      nowrap: [0, 6, 7, 10].map(index => getComputedStyle(cells[index]!).whiteSpace),
      actions, scrollable: wrapper.scrollWidth > wrapper.clientWidth,
    }
  })
  expect(measurements.nowrap).toEqual(['nowrap', 'nowrap', 'nowrap', 'nowrap'])
  expect(measurements.actions).toHaveLength(3)
  expect(new Set(measurements.actions).size).toBe(1)
  expect(measurements.scrollable).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('ups-narrow.png'), animations: 'disabled' })
  await table.locator('.v-table__wrapper').evaluate(el => { el.scrollLeft = el.scrollWidth })
  await page.screenshot({ path: testInfo.outputPath('ups-narrow-actions.png'), animations: 'disabled' })
})
