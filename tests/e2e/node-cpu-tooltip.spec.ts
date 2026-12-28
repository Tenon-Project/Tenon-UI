import { expect, test } from '@playwright/test'
import { loginThroughUi } from './support/auth'
import { INSTALL_NODE_UUID, installViewerPermissions, mockOfflineNode } from './support/nodeInstallStatus'

for (const scenario of [
  { name: '32-core desktop', width: 1440, height: 900, count: 32, columns: 4, scroll: false, dark: false },
  { name: '64-core dark desktop', width: 1440, height: 900, count: 64, columns: 4, scroll: true, dark: true },
  { name: '128-core narrow', width: 390, height: 720, count: 128, columns: 2, scroll: true, dark: false },
]) {
  test(`CPU hover layout: ${scenario.name}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: scenario.width, height: scenario.height })
    if (scenario.dark) {
      await page.addInitScript(() => {
        localStorage.setItem('tenon-theme-preference', 'dark')
        localStorage.setItem('tenon-theme', 'dark')
      })
    }
    await loginThroughUi(page, { user: {
      id: 61, userName: 'cpu-viewer', realName: 'CPU Viewer',
      email: 'cpu-viewer@example.test', permissions: installViewerPermissions,
    } })
    const readings = Array.from({ length: scenario.count }, (_, i) => i === scenario.count - 1 ? 100 : Math.round((i * 73) % 1000) / 10)
    await mockOfflineNode(page, { permissions: installViewerPermissions, state: { latestTask: null }, reported: true, reportedCpuCores: readings })
    await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)
    const ring = page.locator('.node-status .cpu .v-progress-circular')
    await expect(ring).toBeVisible()
    if (scenario.dark) await expect(page.locator('.v-application')).toHaveClass(/v-theme--dark/)
    const tooltip = page.locator('.v-tooltip.v-overlay--active .v-overlay__content')
    if (!scenario.scroll) {
      await page.keyboard.press('Tab')
      await ring.focus()
      await expect(tooltip).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(tooltip).toHaveCount(0)
      await ring.evaluate(el => (el as HTMLElement).blur())
    }
    await ring.hover()
    await expect(tooltip).toBeVisible()
    // Vuetify 的打开缩放动画结束后再读取实际布局，避免过渡帧误判。
    await expect(tooltip).not.toHaveClass(/enter-active|enter-to/)
    const chips = tooltip.locator('.v-chip')
    await expect(chips).toHaveCount(scenario.count)
    await expect(chips.first()).toContainText('CPU 0')
    await expect(chips.last()).toContainText(`CPU ${scenario.count - 1}`)
    const geometry = await chips.evaluateAll(elements => {
      const boxes = elements.map(element => element.getBoundingClientRect())
      return { columns: new Set(boxes.map(box => Math.round(box.left))).size,
        smallest: Math.min(...boxes.map(box => box.width)), largest: Math.max(...boxes.map(box => box.width)) }
    })
    expect(geometry.columns).toBe(scenario.columns)
    expect(geometry.largest - geometry.smallest).toBeLessThan(2)
    const box = await tooltip.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.height).toBeLessThanOrEqual(322)
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(scenario.width + 1)
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.y + box!.height).toBeLessThanOrEqual(scenario.height + 1)
    await page.screenshot({ path: testInfo.outputPath('cpu-hover.png') })
    if (scenario.scroll) {
      const scrollArea = tooltip.locator('.cpu-core-scroll')
      await scrollArea.hover({ position: { x: 15, y: 20 } })
      await page.mouse.wheel(0, 4000)
      await expect.poll(() => scrollArea.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
      await expect.poll(() => chips.last().evaluate(el => {
        const own = el.getBoundingClientRect()
        const parent = el.closest('.cpu-core-scroll')!.getBoundingClientRect()
        return own.top >= parent.top && own.bottom <= parent.bottom + 1
      })).toBe(true)
      await expect(tooltip).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath('cpu-hover-scrolled.png') })
    }
  })
}
