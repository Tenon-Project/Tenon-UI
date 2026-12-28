import { expect, test } from '@playwright/test'
import { apiData, loginThroughUi } from './support/auth'

test('大屏缩放后拖动跟手，模块库支持取消、落位和撤销', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 920 })
  await loginThroughUi(page, {
    user: { id: 1, userName: 'admin', realName: '管理员', email: 'admin@example.test', permissions: ['setting.manage'] },
  })
  await page.route('**/api/settings/schema', route => route.fulfill(apiData({
    navigation: [{ key: 'screen', title: '大屏配置', order: 1, sections: [{ key: 'screen', title: '大屏配置' }] }],
    sections: { screen: {} },
  })))
  await page.route('**/api/screen/config', route => route.fulfill(apiData({
    layout: { version: 2, modules: [
      { id: 'stat.total_count', type: 'stat', key: 'total_count', x: 0, y: 0, w: 4, h: 2 },
    ] },
  })))
  await page.goto('/admin/settings')
  const canvas = page.locator('.preview-canvas')
  await expect(canvas).toBeVisible()
  const cells = canvas.locator('.layout-module')
  await expect(cells).toHaveCount(1)
  await cells.first().hover()
  const origin = (await cells.first().boundingBox())!
  await page.mouse.move(origin.x + 20, origin.y + 20)
  await page.mouse.down()
  await page.mouse.move(origin.x + 33, origin.y + 24)
  expect((await cells.first().boundingBox())!.x - origin.x).toBeCloseTo(13, 0)
  await page.mouse.move(origin.x + 200, origin.y + 100)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(async () => (await cells.first().boundingBox())!.x).toBeCloseTo(origin.x, 0)

  const source = page.locator('.module-library .module-option:not(.module-option--added)').first()
  const preview = page.locator('.library-drag-preview')
  for (const cancel of [true, false]) {
    await source.hover()
    await page.mouse.down()
    await page.mouse.move(origin.x + 320, origin.y + 130, { steps: 8 })
    await expect(preview).toBeVisible()
    await expect(canvas.locator('.drop-ghost__badge')).toHaveText('4 × 2')
    if (cancel) await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(preview).toHaveCount(0)
    await expect(cells).toHaveCount(cancel ? 1 : 2)
  }
  await page.keyboard.press('Control+z')
  await expect(cells).toHaveCount(1)
  await expect(page.locator('.fullscreen-header .v-chip')).toHaveCount(0)

  const frame = (await canvas.boundingBox())!
  await cells.first().locator('.resize-handle').hover()
  await page.mouse.down()
  await page.mouse.move(frame.x + frame.width - 2, frame.y + frame.height - 2)
  await page.mouse.up()
  await expect(cells.first()).toHaveCSS('grid-column-end', 'span 24')
  await expect(cells.first()).toHaveCSS('grid-row-end', 'span 18')
  await source.hover()
  await page.mouse.down()
  await page.mouse.move(origin.x + 320, origin.y + 130, { steps: 5 })
  await page.mouse.up()
  await expect(page.locator('.screen-editor-feedback')).toContainText('没有足够空间')
  await expect(cells).toHaveCount(1)
  const close = page.locator('.toolbar-actions button').last()
  await close.click()
  await page.locator('.server-confirm-dialog__cancel').click()
  await expect(cells.first()).toHaveCSS('grid-column-end', 'span 24')
  await close.click()
  await page.locator('.server-confirm-dialog__confirm').click()
  await page.getByRole('button', { name: '打开全屏编辑器' }).click()
  await expect(cells.first()).toHaveCSS('grid-column-end', 'span 4')
  await expect(cells.first()).toHaveCSS('grid-row-end', 'span 2')
  await expect(page.locator('.history-actions button').first()).toBeDisabled()
  expect(errors).toEqual([])
})
