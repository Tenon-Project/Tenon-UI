import { expect, test, type Page } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

const NODE_UUID = 'node-process-e2e'
const NODE_NAME = '进程节点'

const permissions = [
  'node.view',
  'node.view_all',
  'node.process.read',
  'node.process.kill',
]

const overviewData = {
  base_info: {
    node_description: null,
    node_hostname: 'process-host',
    node_memory_total: 16 * 1024 * 1024 * 1024,
    node_name: NODE_NAME,
    node_swap_total: 0,
    node_system_boot_time: '2026-08-01T00:00:00Z',
    node_system_build_version: 'test',
    node_system_type: 'Linux',
    node_system_version: 'test',
    node_group: '核心服务集群',
    node_group_id: 7,
    node_tags: [],
    node_uuid: NODE_UUID,
    node_online: true,
      safe_flags: { process_list: true },
    node_system_info: {
      hostname: 'process-host',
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
    timestamp: '2026-08-01T00:00:00Z',
  },
}

const processRows = Array.from({ length: 200 }, (_, index) => ({
  pid: 1000 + index,
  name: `proc-${String(index).padStart(3, '0')}`,
  username: 'worker',
  status: 'sleeping',
  cpu_percent: 0.5,
  memory_usage: 1.2,
  swap_usage: 4096,
}))

async function seedAuthenticatedUser(page: Page): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: 91,
      userName: 'process-operator',
      realName: 'Process Operator',
      email: 'process-operator@example.test',
      permissions,
    },
  })
}

async function mockNodeControl(page: Page): Promise<{
  getQueries: string[]
  killPayloads: Array<Record<string, unknown>>
}> {
  const getQueries: string[] = []
  const killPayloads: Array<Record<string, unknown>> = []

  await page.route(`**/api/nodes/${NODE_UUID}`, route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname !== `/api/nodes/${NODE_UUID}`) return route.fallback()
    return route.fulfill(apiData({
      node_uuid: NODE_UUID,
      node_name: NODE_NAME,
      effectivePermissions: permissions,
    }))
  })
  await page.route(`**/api/nodes/${NODE_UUID}/ws-ticket**`, route => route.fulfill(apiData({
    ticket: 'node-process-ticket',
    ws_url: `/ws/node/live/${NODE_UUID}/?ticket=node-process-ticket`,
    expires_in: 30,
  })))
  await page.route(`**/api/nodes/${NODE_UUID}/overview**`, route => route.fulfill(apiData(overviewData)))
  await page.routeWebSocket(`**/ws/node/live/${NODE_UUID}/**`, ws => {
    ws.send(JSON.stringify({ action: 'init', data: overviewData }))
    ws.send(JSON.stringify({ action: 'node:update_usage_data', data: overviewData.usage }))
  })
  await page.route(`**/api/nodes/${NODE_UUID}/processes**`, async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname.endsWith('/processes/kill')) {
      killPayloads.push(request.postDataJSON() as Record<string, unknown>)
      return route.fulfill(apiData({ ok: true, code: 'OK', message: 'killed' }))
    }
    if (url.pathname.endsWith('/processes')) {
      getQueries.push(url.search)
      return route.fulfill(apiData({ process_list: processRows }))
    }
    return route.fallback()
  })

  return { getQueries, killPayloads }
}

test('进程列表虚拟滚动只渲染可视行，搜索与结束进程后强制刷新', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await seedAuthenticatedUser(page)
  const { getQueries, killPayloads } = await mockNodeControl(page)

  await page.goto(`/node_manager/node?panel=processes#${NODE_UUID}`)
  await expect(page.getByRole('heading', { name: NODE_NAME })).toBeVisible()

  // 200 行数据下只渲染首屏附近的虚拟行，末尾行不在 DOM 中。
  await expect(page.getByText('proc-000', { exact: true })).toBeVisible()
  await expect(page.getByText('proc-199', { exact: true })).toHaveCount(0)

  // 搜索命中末尾进程后，虚拟行随过滤结果更新。
  await page.getByRole('textbox', {name: '搜索进程', exact:true}).fill('proc-199')
  await expect(page.getByText('proc-199', { exact: true })).toBeVisible()
  await expect(page.getByText('proc-000', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: '结束进程', exact: true }).click()
  await expect(page.getByText(/确定要结束proc-199\(PID:1199\)进程吗/)).toBeVisible()
  await page.getByRole('button', { name: '确定', exact: true }).click()

  await expect.poll(() => killPayloads).toEqual([{ pid: 1199, tree_mode: false }])
  await expect.poll(() => getQueries.filter(query => query.includes('fresh=true')).length).toBe(1)
  expect(pageErrors).toEqual([])
})
