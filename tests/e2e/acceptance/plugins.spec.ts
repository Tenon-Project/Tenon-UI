// @plugins 插件管理验收：列表渲染/搜索过滤/空态/禁用确认对话框（取消不改状态）。
// 真实的启用/禁用状态机由栈准备阶段（enable_plugins 审批闭环）与插件域套件覆盖；
// 此处验证管理页 UI 契约，取消操作保证无数据面副作用。
import { expect } from '@playwright/test'
import { test } from './support/pointResult'
import { loginAs } from './support/auth'

const ITEMS = '.plugin-list__item'

async function gotoPlugins(page: import('@playwright/test').Page) {
  await loginAs(page, 'admin')
  await page.goto('/plugins', { waitUntil: 'domcontentloaded' })
  const items = page.locator(ITEMS)
  await expect.poll(async () => items.count(), { timeout: 30_000 })
    .toBeGreaterThan(0)
  return items
}

test.describe('@plugins 插件管理', () => {
  test('插件列表渲染且每行带状态标签', async ({ page }) => {
    const items = await gotoPlugins(page)
    await expect(items.first().locator('.v-chip').first()).toBeVisible()
  })

  test('搜索过滤命中与无匹配空态', async ({ page }) => {
    const items = await gotoPlugins(page)
    // title 元素包裹「名称 + 状态 chip」（innerText 含换行）：搜索关键词只取
    // 首行名称，整段填入搜索框会因含状态文案而无匹配（真实验收失败根因）
    const name = (await items.first().locator('.v-list-item-title').first()
      .innerText()).trim().split('\n')[0].trim()
    const box = page.getByPlaceholder(/搜索插件|Search plugins/i).first()
    await box.fill(name)
    await expect(items.filter({ hasText: name }).first()).toBeVisible()
    await box.fill('zz-no-match-zzz-9999')
    await expect(page.getByText(/未找到匹配的插件|No matching plugins/i))
      .toBeVisible({ timeout: 15_000 })
  })

  test('禁用确认对话框：打开后取消，状态不变', async ({ page }) => {
    const items = await gotoPlugins(page)
    const enabled = items.filter({ hasText: /已启用|Enabled/i })
    if ((await enabled.count()) === 0) {
      test.skip(true, '环境内无已启用插件，无法验证禁用确认流程')
    }
    const target = enabled.first()
    const chipBefore = (await target.locator('.v-chip').first().innerText()).trim()
    // Vuetify v-switch 无 role="switch"；可见轨道 .v-switch__track 又被透明的
    // input[type=checkbox]（.v-selection-control__input）盖住并拦截指针事件——
    // 真实用户点击落点就是这个 input（点击后 change 触发开关），直接点
    // track div 会被 input 挡住而 30s 超时（真实验收实证）
    await target.locator('input[type="checkbox"]').first().click()
    const dialog = page.getByRole('dialog').last()
    await expect(dialog.getByText(/禁用插件|Disable plugin/i)).toBeVisible()
    await dialog.getByRole('button', { name: /取消|Cancel/i }).click()
    await expect(dialog).toBeHidden({ timeout: 15_000 })
    // 取消后状态标签与操作前一致（无副作用）
    const chipAfter = (await target.locator('.v-chip').first().innerText()).trim()
    expect(chipAfter).toBe(chipBefore)
  })
})
