// @nodes 节点管理验收：节点列表渲染且验收 CPU 节点在线。
// 节点接线（nodeops attach）在套件运行前完成，此处只验证页面侧可见性。
import { expect, test } from '@playwright/test'
import { loginAs } from './support/auth'
import { pStr } from './support/params'

test.describe('@nodes 节点管理', () => {
  test('节点列表渲染且 CPU 节点在线', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/node_manager/nodeList', { waitUntil: 'domcontentloaded' })
    // 默认卡片视图（SimpleView）：节点名与在线状态胶囊可见
    const cpuName = pStr('node_cpu_name')
    const name = page.getByText(cpuName).first()
    const onlinePill = page.locator('.machine-status-pill--online').first()
    await expect(name).toBeVisible({ timeout: 30_000 })
    await expect(onlinePill).toBeVisible({ timeout: 30_000 })
  })
})
