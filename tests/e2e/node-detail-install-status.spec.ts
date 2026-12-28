import { expect, test, type Page } from '@playwright/test'

import {
  FAILED_INSTALL_TASK_ID,
  INSTALL_FAILURE,
  INSTALL_NODE_NAME,
  INSTALL_NODE_UUID,
  INSTALL_REPORTED_HOSTNAME,
  RETRY_INSTALL_TASK_ID,
  failedInstallTask,
  installOperatorPermissions,
  installViewerPermissions,
  mockOfflineNode,
} from './support/nodeInstallStatus'
import type { InstallApiState } from './support/nodeInstallStatus'
import { loginThroughUi } from './support/auth'

/** 节点握手到第一帧遥测之间的间隔：要越过页面两次概览补读的最小间隔。 */
const FIRST_TELEMETRY_DELAY_MS = 1700

async function seedUser(page: Page, permissions: string[]): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: 61,
      userName: 'install-operator',
      realName: 'Install Operator',
      email: 'install-operator@example.test',
      permissions,
    },
  })
}

async function assertNoViewportOverflow(page: Page, name: string): Promise<void> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }))
  expect(overflow, `${name} should not horizontally overflow the viewport`).toEqual({
    scrollWidth: overflow.clientWidth,
    clientWidth: overflow.clientWidth,
    bodyScrollWidth: overflow.clientWidth,
  })
}

test('节点详情默认进入状态页：离线节点也能看到安装状态、进度与重试入口', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await seedUser(page, installOperatorPermissions)
  const state: InstallApiState = { latestTask: failedInstallTask() }
  const { calls } = await mockOfflineNode(page, { permissions: installOperatorPermissions, state })
  // 旧版本留在浏览器里的面板偏好不得再把人带到别的功能域。
  await page.addInitScript(() => {
    window.localStorage.setItem('tenon:node-control:last-panel', 'system-maintenance')
    window.localStorage.setItem('tenon:node-control:last-tab', 'SystemMaintenance')
  })

  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)

  const stage = page.getByTestId('node-workspace-stage')
  await expect(page.getByRole('heading', { name: INSTALL_NODE_NAME })).toBeVisible()
  await expect(stage).toHaveAttribute('data-active-operation', 'overview')
  await expect(page.locator('[data-operation-id="overview"]')).toHaveAttribute('aria-current', 'page')

  // 状态页：节点离线时没有实时卡片，但安装状态必须摆在最前面。
  const installCard = page.getByTestId('overview-install-card')
  await expect(installCard).toBeVisible()
  await expect(page.getByTestId('overview-install-status')).toHaveText('失败')
  await expect(installCard).toContainText(INSTALL_FAILURE)
  await expect(installCard).toContainText('安装进度')
  await expect(installCard.getByRole('button', { name: '修改 SSH 凭证并重试' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '节点离线' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '节点信息' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '系统状态' })).toHaveCount(0)
  await expect(page.getByTestId('overview-install-error')).toHaveCount(0)
  await expect.poll(() => calls.listQueries).toHaveLength(1)
  const listQuery = new URLSearchParams(calls.listQueries[0] ?? '')
  expect(Object.fromEntries(listQuery)).toEqual({ page: '1', pageSize: '1' })

  // 远程安装对从未上线的节点同样可用：不能被离线占位挡住，进度入口带着当前状态。
  await page.locator('[data-operation-id="install"]').click()
  await expect(stage).toHaveAttribute('data-active-operation', 'install')
  await expect(stage).not.toHaveAttribute('inert', /.*/)
  await expect(page.locator('.node-workspace__overlay')).toHaveCount(0)
  const progressEntry = page.getByTestId('node-install-progress')
  await expect(progressEntry).toHaveAccessibleName('安装进度')
  await expect(page.getByRole('row').filter({ has: progressEntry })).toContainText('失败')
  await expect(page.locator('.node-install-panel__toolbar')).not.toContainText(INSTALL_NODE_NAME)

  await progressEntry.click()
  const dialog = page.getByTestId('node-install-progress-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(INSTALL_FAILURE)
  await expect(dialog).toContainText('执行失败')

  // 重试只需要重新提供凭证，安装动作与安装选项沿用失败的那次任务。
  await dialog.getByRole('button', { name: '修改 SSH 凭证并重试' }).click()
  await expect(dialog.getByLabel('目标主机')).toHaveValue('192.168.100.10')
  await dialog.getByLabel('密码', { exact: true }).fill('retry-secret')
  await dialog.getByRole('button', { name: '确定', exact: true }).click()

  await expect.poll(() => calls.startPayloads).toEqual([expect.objectContaining({
    action: 'install',
    allow_unknown_host: false,
    use_saved_credential: false,
    enable_docker: false,
    code: '',
    ssh: expect.objectContaining({
      host: '192.168.100.10',
      port: 22,
      username: 'root',
      auth_method: 'password',
      password: 'retry-secret',
    }),
  })])
  await expect.poll(() => calls.taskDetailIds).toContain(RETRY_INSTALL_TASK_ID)
  await expect(dialog).toContainText('安装任务开始')

  // 回到状态页：缓存的面板重新读取，显示的是重试后的新任务。
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await page.locator('[data-operation-id="overview"]').click()
  await expect(page.getByTestId('overview-install-status')).toHaveText('执行中')
  await expect(page.getByTestId('overview-install-card')).toContainText('安装任务开始')

  expect(pageErrors).toEqual([])
})

test('手动恢复上线后自动隐藏历史安装失败，安装记录仍可查看', async ({ page }) => {
  await seedUser(page, installOperatorPermissions)
  const state: InstallApiState = { latestTask: failedInstallTask() }
  const handles = await mockOfflineNode(page, { permissions: installOperatorPermissions, state })
  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)
  const card = page.getByTestId('overview-install-card')
  await expect(card).toContainText(INSTALL_FAILURE)

  // 不触发远程重试或取消，只模拟已通过手动方式恢复的在线节点。
  handles.setReported(true)
  handles.pushNodeEvent('node:online', { node_uuid: INSTALL_NODE_UUID, node_online: true })
  await expect(page.getByRole('heading', { name: '系统状态' })).toBeVisible()
  await expect(card).toHaveCount(0)
  expect(handles.calls.startPayloads).toEqual([])

  await page.locator('[data-operation-id="install"]').click()
  const progress = page.getByTestId('node-install-progress')
  await expect(page.getByRole('row').filter({ has: progress })).toContainText('失败')
  await progress.click()
  await expect(page.getByTestId('node-install-progress-dialog')).toContainText(INSTALL_FAILURE)
})

test('链接明确指定功能域时恢复该功能域，切换后地址栏与当前功能域一致', async ({ page }) => {
  await seedUser(page, installOperatorPermissions)
  const state: InstallApiState = { latestTask: failedInstallTask() }
  await mockOfflineNode(page, { permissions: installOperatorPermissions, state })

  await page.goto(`/node_manager/node?panel=storage&uuid=${INSTALL_NODE_UUID}`)
  const stage = page.getByTestId('node-workspace-stage')
  await expect(stage).toHaveAttribute('data-active-operation', 'storage')
  await expect(page.getByTestId('overview-install-card')).toHaveCount(0)

  await page.locator('[data-operation-id="overview"]').click()
  await expect(stage).toHaveAttribute('data-active-operation', 'overview')
  await expect(page).toHaveURL(`/node_manager/node?panel=overview&uuid=${INSTALL_NODE_UUID}`)
  await expect(page.getByTestId('overview-install-card')).toBeVisible()

  // 刷新后功能域随地址恢复，而不是依赖浏览器里记住的面板。
  await page.reload()
  await expect(stage).toHaveAttribute('data-active-operation', 'overview')
  await expect(page.getByTestId('overview-install-card')).toBeVisible()
})

test('只有查看权限的用户看不到安装状态，页面也不会请求安装接口', async ({ page }) => {
  await seedUser(page, installViewerPermissions)
  const state: InstallApiState = { latestTask: failedInstallTask() }
  const { calls } = await mockOfflineNode(page, { permissions: installViewerPermissions, state })

  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)
  await expect(page.getByTestId('node-workspace-stage')).toHaveAttribute('data-active-operation', 'overview')
  await expect(page.locator('[data-operation-id="install"]')).toHaveCount(0)
  await page.waitForLoadState('networkidle')

  await expect(page.getByTestId('overview-install-card')).toHaveCount(0)
  await expect(page.getByTestId('overview-install-error')).toHaveCount(0)
  expect(calls.listQueries).toEqual([])
  expect(calls.taskDetailIds).toEqual([])
})

test('最近一次安装已成功时状态页不再显示安装卡片', async ({ page }) => {
  await seedUser(page, installOperatorPermissions)
  const state: InstallApiState = { latestTask: { ...failedInstallTask(), status: 3, error_message: '' } }
  const { calls } = await mockOfflineNode(page, { permissions: installOperatorPermissions, state })

  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)
  await expect(page.getByRole('heading', { name: '节点离线' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '节点信息' })).toHaveCount(0)
  await page.waitForLoadState('networkidle')

  await expect(page.getByTestId('overview-install-card')).toHaveCount(0)
  await expect(calls.listQueries).toHaveLength(1)
})

test('尚未上报基础信息的离线节点：状态页显示离线占位，不盖整页遮罩', async ({ page }) => {
  await seedUser(page, installOperatorPermissions)
  const state: InstallApiState = { latestTask: null }
  await mockOfflineNode(page, { permissions: installOperatorPermissions, state })

  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)
  await expect(page.getByTestId('node-workspace-stage')).toHaveAttribute('data-active-operation', 'overview')
  // 真实接口对未上报的节点同样返回 base_info 对象，只有系统信息为空。
  await expect(page.getByRole('heading', { name: '节点离线' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '节点信息' })).toHaveCount(0)
  await expect(page.getByTestId('node-offline-state')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '节点离线中！' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '系统状态' })).toHaveCount(0)
  await expect(page.getByTestId('overview-install-card')).toHaveCount(0)
})

test('重试后节点上线：状态页自动补齐节点信息，不用刷新页面', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await seedUser(page, installOperatorPermissions)
  const state: InstallApiState = { latestTask: failedInstallTask() }
  const handles = await mockOfflineNode(page, { permissions: installOperatorPermissions, state })

  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)
  const installCard = page.getByTestId('overview-install-card')
  const stage = page.getByTestId('node-workspace-stage')
  const reportedHostname = page.locator('.node-context').getByText(INSTALL_REPORTED_HOSTNAME, { exact: true })
  await expect(installCard).toBeVisible()
  await expect.poll(() => handles.overviewReads).toBe(1)
  await expect(reportedHostname).toHaveCount(0)

  // 在状态页直接重试。
  await installCard.getByRole('button', { name: '修改 SSH 凭证并重试' }).click()
  await installCard.getByLabel('密码', { exact: true }).fill('retry-secret')
  await installCard.getByRole('button', { name: '确定', exact: true }).click()
  await expect.poll(() => handles.calls.startPayloads).toHaveLength(1)

  // 节点上线瞬间基础信息还没写进库：第一次补读仍拿不到系统信息，但在线卡片已经出现。
  handles.pushNodeEvent('node:online', { node_uuid: INSTALL_NODE_UUID, node_online: true })
  await expect.poll(() => handles.overviewReads).toBe(2)
  await expect(stage.getByRole('heading', { name: '系统状态' })).toBeVisible()
  await expect(reportedHostname).toHaveCount(0)

  // 节点客户端开始上报后，下一帧遥测触发补读，节点信息随即填满。
  await page.waitForTimeout(FIRST_TELEMETRY_DELAY_MS)
  handles.setReported(true)
  handles.pushNodeEvent('node:update_usage_data', { cpu_usage: 23 })
  await expect.poll(() => handles.overviewReads).toBeGreaterThanOrEqual(3)
  await expect(reportedHostname).toBeVisible()
  // 最新用量一并补齐：系统状态卡片里出现 CPU 使用率，监控卡片可用。
  await expect(stage.locator('.node-status').getByText('23 %').first()).toBeVisible()
  await expect(stage.getByRole('heading', { name: '监控' })).toBeVisible()

  expect(pageErrors).toEqual([])
})

test('手机视口下状态页的安装状态完整可见且不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedUser(page, installOperatorPermissions)
  const state: InstallApiState = { latestTask: failedInstallTask() }
  await mockOfflineNode(page, { permissions: installOperatorPermissions, state })

  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)
  const operationSelect = page.getByTestId('mobile-operation-select')
  await expect(operationSelect).toHaveValue('overview')
  await expect(operationSelect.locator('option[value="install"]')).toHaveCount(1)

  const installCard = page.getByTestId('overview-install-card')
  await expect(installCard).toBeVisible()
  await expect(page.getByTestId('overview-install-status')).toHaveText('失败')
  await expect(installCard.getByRole('button', { name: '修改 SSH 凭证并重试' })).toBeVisible()
  await installCard.scrollIntoViewIfNeeded()
  await assertNoViewportOverflow(page, 'node status / mobile')

  await installCard.getByRole('button', { name: '修改 SSH 凭证并重试' }).click()
  await expect(installCard.getByLabel('目标主机')).toHaveValue('192.168.100.10')
  await assertNoViewportOverflow(page, 'node status retry form / mobile')
})
