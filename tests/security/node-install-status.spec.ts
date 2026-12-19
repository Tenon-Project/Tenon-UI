import { expect, test, type Page } from '@playwright/test'

import {
  INSTALL_FAILURE,
  INSTALL_NODE_UUID,
  INSTALL_STREAM_PATH,
  INSTALL_STREAM_PURPOSE,
  failedInstallTask,
  installOperatorPermissions,
  installViewerPermissions,
  mockOfflineNode,
} from '../e2e/support/nodeInstallStatus'
import type { InstallApiState } from '../e2e/support/nodeInstallStatus'
import { loginThroughUi } from '../e2e/support/auth'

async function loginAs(page: Page, permissions: string[], userId: number): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: userId,
      userName: 'install-boundary-user',
      realName: 'Install Boundary',
      email: 'install-boundary@example.test',
      permissions,
    },
  })
}

test.describe('节点安装状态的权限边界', () => {
  test('没有 node.edit 的用户从地址直达远程安装会被回退，页面不发出任何安装请求', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))

    await loginAs(page, installViewerPermissions, 71)
    const state: InstallApiState = { latestTask: failedInstallTask() }
    const { calls, ticketCalls } = await mockOfflineNode(page, { permissions: installViewerPermissions, state })

    await page.goto(`/node_manager/node?panel=install&uuid=${INSTALL_NODE_UUID}`)
    await expect(page.getByTestId('node-workspace-stage')).toHaveAttribute('data-active-operation', 'overview')
    await expect(page.locator('[data-operation-id="install"]')).toHaveCount(0)
    await expect(page.getByTestId('mobile-operation-select').locator('option[value="install"]')).toHaveCount(0)
    await page.waitForLoadState('networkidle')

    // 状态页卡片不渲染；任务列表、任务详情、已保存凭证、实时流取票一个都不请求。
    await expect(page.getByTestId('overview-install-card')).toHaveCount(0)
    await expect(page.getByTestId('overview-install-error')).toHaveCount(0)
    expect(calls.listQueries).toEqual([])
    expect(calls.taskDetailIds).toEqual([])
    expect(calls.credentialReads).toBe(0)
    expect(ticketCalls.filter(call => call.path === INSTALL_STREAM_PATH)).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('有 node.edit 的用户可以进入远程安装并取到安装任务流的票', async ({ page }) => {
    await loginAs(page, installOperatorPermissions, 72)
    const state: InstallApiState = { latestTask: failedInstallTask() }
    const { calls, ticketCalls } = await mockOfflineNode(page, { permissions: installOperatorPermissions, state })

    await page.goto(`/node_manager/node?panel=install&uuid=${INSTALL_NODE_UUID}`)
    await expect(page.getByTestId('node-workspace-stage')).toHaveAttribute('data-active-operation', 'install')
    await expect.poll(() => calls.credentialReads).toBeGreaterThan(0)
    await expect.poll(() => calls.listQueries.length).toBeGreaterThan(0)
    await expect.poll(() => ticketCalls).toContainEqual({ purpose: INSTALL_STREAM_PURPOSE, path: INSTALL_STREAM_PATH })
  })

  test('服务端拒绝安装任务流取票时页面保持可用且不再重试', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))

    await loginAs(page, installOperatorPermissions, 73)
    const state: InstallApiState = { latestTask: failedInstallTask() }
    const { ticketCalls } = await mockOfflineNode(page, {
      permissions: installOperatorPermissions,
      state,
      denyInstallStreamTicket: true,
    })

    await page.goto(`/node_manager/node?panel=install&uuid=${INSTALL_NODE_UUID}`)
    const streamTickets = () => ticketCalls.filter(call => call.path === INSTALL_STREAM_PATH)
    await expect.poll(streamTickets).toHaveLength(1)

    // 连接状态停在「连接失败」；退避重试的几个时间点过去后取票次数不再增加。
    await expect(page.locator('.node-install-block', { hasText: '安装任务' }).getByText('连接失败')).toBeVisible()
    await page.waitForTimeout(3500)
    expect(streamTickets()).toHaveLength(1)

    // 收口只影响实时流：安装任务与失败原因仍然可读。
    await expect(page.getByText(INSTALL_FAILURE).first()).toBeVisible()
    expect(pageErrors).toEqual([])
  })
})
