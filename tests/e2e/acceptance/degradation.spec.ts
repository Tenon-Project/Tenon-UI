// @degradation 降级 UI（S3）验收：运行于 s3_degrade 运维阶段之后、s3_recover 之前。
// 调研结论：前端无全局降级 banner；降级/恢复经域事件通知超管，页面侧可观测面为
// 「面板仍可用 + 消息中心收到降级通知」。此处按该契约断言。
import { expect } from '@playwright/test'
import { test } from './support/pointResult'
import { loginAs } from './support/auth'

test.describe('@degradation 降级 UI（S3）', () => {
  test('S3 停止后面板仍可用', async ({ page }) => {
    await loginAs(page, 'admin')
    await expect(page).not.toHaveURL(/\/login/)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 30_000 })
      .catch(() => undefined)
    await expect(page).not.toHaveURL(/\/error\//)
    await expect(page.locator('.v-application')).toBeVisible()
  })

  test('消息中心收到 S3 降级通知（域事件→通知链路，90s 轮询等待）', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/message', { waitUntil: 'domcontentloaded' })
    // 源特定文案（「S3存储 降级告警」）：防止误匹配 TDengine 等其他源的降级通知
    await expect(page.getByText(/S3存储 降级告警|S3.*degraded/i).first()).toBeVisible({ timeout: 90_000 })
  })

  test('消息中心收到 TDengine 降级通知（域事件→通知链路，90s 轮询等待）', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/message', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText(/TDengine 降级告警|TDengine degraded/i).first()).toBeVisible({ timeout: 90_000 })
  })
})
