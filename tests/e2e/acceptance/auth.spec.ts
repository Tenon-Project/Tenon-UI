// @auth 登录与 2FA 验收：真实登录页表单 + 双因子面板，不绕过 UI。
import { expect } from '@playwright/test'
import { test } from './support/pointResult'
import { loginAs } from './support/auth'
import { pStr } from './support/params'

test.describe('@auth 登录与 2FA', () => {
  test('管理员真实登录进入面板（已绑定 2FA 时自动完成双因子）', async ({ page }) => {
    await loginAs(page, 'admin')
    await expect(page).not.toHaveURL(/\/login/)
    // 应用外壳渲染（Vuetify 根节点可见，且未落到错误页）
    await expect(page.locator('.v-application')).toBeVisible()
    await expect(page).not.toHaveURL(/\/error\//)
  })

  test('错误口令被拒绝且停留在登录页', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' })
    await page.getByPlaceholder(/用户名|Enter username/i).first()
      .fill(pStr('admin_username'))
    await page.getByPlaceholder(/密码|Enter password/i).first()
      .fill('Wrong-Pass@9999')
    await page.locator('.login-submit').first().click()
    // 等登录请求收敛后再断言（避免读到请求未回的中间态）
    await page.waitForLoadState('networkidle', { timeout: 30_000 })
      .catch(() => undefined)
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByPlaceholder(/用户名|Enter username/i).first())
      .toBeVisible()
  })
})
