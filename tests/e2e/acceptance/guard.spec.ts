// @guard 确认中心（guard）验收：审批与确认页渲染、tab 完整性、设置页可达。
import { expect } from '@playwright/test'
import { test } from './support/pageTiming'
import { loginAs } from './support/auth'

test.describe('@guard 确认中心', () => {
  test('审批与确认页渲染：标题、关键 tab 与列表/空态', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/guard', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText(/审批与确认|Approvals/i).first()).toBeVisible()
    await expect(page.getByRole('tab', { name: /我的待办|My inbox/i })).toBeVisible()
    await expect(page.getByRole('tab', { name: /确认记录|Confirmations/i })).toBeVisible()
    await expect(page.getByRole('tab', { name: /预授权|Standing grants/i })).toBeVisible()
    // 列表区二选一：有数据行 或 明确的空态文案（不允许空白屏）
    const main = page.locator('.v-main').first()
    const empty = main.getByText(/暂无审批记录|No approval records/i)
    const rows = main.locator('table tbody tr')
    await expect(async () => {
      const emptyVisible = await empty.first().isVisible().catch(() => false)
      expect(emptyVisible || (await rows.count()) > 0).toBeTruthy()
    }).toPass({ timeout: 15_000 })
  })

  test('审批与确认设置页对管理员可达（非 403/404）', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/guard/settings', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 30_000 })
      .catch(() => undefined)
    await expect(page).not.toHaveURL(/\/error\//)
    await expect(page.locator('.v-application')).toBeVisible()
  })
})
