// @nodes 节点管理验收：节点列表渲染且验收 CPU 节点在线。
// 节点接线（nodeops attach）在套件运行前完成，此处只验证页面侧可见性。
import { expect } from '@playwright/test'
import { test } from './support/pointResult'
import { loginAs } from './support/auth'
import { pStr } from './support/params'

test.describe('@nodes 节点管理', () => {
  test('节点列表渲染且 CPU 节点在线', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/node_manager/nodeList', { waitUntil: 'domcontentloaded' })
    // 节点名与在线胶囊同源于一次 GET /api/nodes/（baseData.online）。
    // 面板高负载时该请求可能超过 30s（axios 无前端超时，骨架屏常驻直到
    // 响应到达）：两断言共用一个收敛窗口，且总时长留在每测试预算内
    // （登录 ~20s + 窗口 90s < 宿主 base 120s）。
    const cpuName = pStr('node_cpu_name')
    const name = page.getByText(cpuName).first()
    const onlinePill = page.locator('.machine-status-pill--online').first()
    await expect(async () => {
      await expect(name).toBeVisible()
      await expect(onlinePill).toBeVisible()
    }).toPass({ timeout: 90_000 })
  })
})
