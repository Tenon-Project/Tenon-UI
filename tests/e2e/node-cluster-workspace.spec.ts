import { expect, test, type Page } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

const NODE_UUID = 'node-workspace-e2e'
const GROUP_ID = 7

const workspacePermissions = [
  'node.view',
  'node.view_all',
  'node.telemetry.read',
  'node.process.read',
  'node.terminal.connect',
  'node.file.list',
  'node.file.read',
  'node.file.write',
  'cluster.group.read',
  'cluster.command.read',
  'cluster.command.execute',
  'cluster.file_send.execute',
  'cluster.maintenance.read',
]

async function loginAsWorkspaceOperator(page: Page): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: 71,
      userName: 'workspace-operator',
      realName: 'Workspace Operator',
      email: 'workspace-operator@example.test',
      permissions: workspacePermissions,
    },
  })
}

async function mockWorkspaceGroups(page: Page): Promise<void> {
  await page.route('**/api/groups/**', route => route.fulfill(apiData({
    list: [
      { id: GROUP_ID, name: '核心服务集群' },
      { id: 8, name: '边缘计算集群' },
    ],
    currentPage: 1,
    maxPage: 1,
  })))
}

async function mockNodeControl(page: Page): Promise<void> {
  const overviewData = {
    base_info: {
      node_description: null,
      node_hostname: 'workspace-host',
      node_memory_total: 16 * 1024 * 1024 * 1024,
      node_name: '工作区节点',
      node_swap_total: 0,
      node_system_boot_time: '2026-07-19T00:00:00Z',
      node_system_build_version: 'test',
      node_system_type: 'Linux',
      node_system_version: 'test',
      node_group: '核心服务集群',
      node_group_id: GROUP_ID,
      node_tags: ['role:core'],
      node_uuid: NODE_UUID,
      node_online: true,
      safe_flags: { process_list: true, connect_terminal: true, file_manager: true },
      node_system_info: {
        hostname: 'workspace-host',
        cpu_architecture: 'x86_64',
        system_type: 'Linux',
        core_count: 4,
        memory_total: 16 * 1024 * 1024 * 1024,
      },
    },
    usage: {
      cpu_usage: 2,
      cpu_core: [],
      memory: 8,
      disk_space: [],
      disk_io: [],
      network_io: [],
      accelerators: [],
      timestamp: '2026-07-19T00:00:00Z',
    },
  }
  await page.route(`**/api/nodes/${NODE_UUID}`, route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname !== `/api/nodes/${NODE_UUID}`) return route.fallback()
    return route.fulfill(apiData({
      node_uuid: NODE_UUID,
      node_name: '工作区节点',
      effectivePermissions: workspacePermissions,
    }))
  })
  await page.route(`**/api/nodes/${NODE_UUID}/ws-ticket**`, route => route.fulfill(apiData({
    ticket: 'node-workspace-ticket',
    ws_url: `/ws/node/live/${NODE_UUID}/?ticket=node-workspace-ticket`,
    expires_in: 30,
  })))
  await page.route(`**/api/nodes/${NODE_UUID}/overview**`, route => route.fulfill(apiData(overviewData)))
  await page.routeWebSocket(`**/ws/node/live/${NODE_UUID}/**`, ws => {
    ws.send(JSON.stringify({
      action: 'init',
      data: overviewData,
    }))
    ws.send(JSON.stringify({
      action: 'node:update_usage_data',
      data: overviewData.usage,
    }))
  })
}

test('登录后切换集群能力与目标时持续保留 group_id', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await loginAsWorkspaceOperator(page)
  await mockWorkspaceGroups(page)

  await page.goto(`/node_manager/cluster/workspace/overview?group_id=${GROUP_ID}`)
  await expect(page.getByRole('heading', { name: '核心服务集群' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: '当前工作区集群' })).toBeVisible()

  const workspaceNavigation = page.getByRole('navigation', { name: '集群工作区功能' })
  await workspaceNavigation.getByRole('button', { name: /命令执行/ }).click()
  await expect(page).toHaveURL(new RegExp(`/node_manager/cluster/workspace/execution\\?group_id=${GROUP_ID}$`))

  const groupSelect = page.getByRole('combobox', { name: '当前工作区集群' })
  await groupSelect.focus()
  await groupSelect.press('ArrowDown')
  await page.getByRole('option', { name: '边缘计算集群', exact: true }).click()
  await expect(page).toHaveURL(/\/node_manager\/cluster\/workspace\/execution\?group_id=8$/)

  await workspaceNavigation.getByRole('button', { name: /文件分发/ }).click()
  await expect(page).toHaveURL(/\/node_manager\/cluster\/workspace\/files\?group_id=8$/)
  await expect(page.getByRole('heading', { name: '文件分发' })).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('节点控制分组导航可切换面板并通过所属集群进入同一工作区', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await loginAsWorkspaceOperator(page)
  await mockWorkspaceGroups(page)
  await mockNodeControl(page)

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await expect(page.getByRole('heading', { name: '工作区节点' })).toBeVisible()
  await expect(page.locator('.node-operation-navigation__desktop')).toBeVisible()
  await expect(page.locator('.node-operation-navigation__desktop > section')).toHaveCount(4)

  await page.locator('[data-operation-id="terminal"]').click()
  await expect(page).toHaveURL(new RegExp(`/node_manager/node\\?panel=terminal&uuid=${NODE_UUID}$`))
  await expect(page.getByRole('region', { name: '终端' })).toBeVisible()

  await page.getByRole('link', { name: '核心服务集群' }).click()
  await expect(page).toHaveURL(new RegExp(`/node_manager/cluster/workspace/overview\\?group_id=${GROUP_ID}$`))
  await expect(page.getByRole('heading', { name: '核心服务集群' })).toBeVisible()
  expect(pageErrors).toEqual([])
})
