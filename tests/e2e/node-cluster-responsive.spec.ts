import { expect, test, type Page } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

const GROUP_ID = 7
const NODE_UUID = 'responsive-node-01'
const breakpoints = [
  { name: 'desktop', width: 1440, height: 960 },
  { name: 'tablet', width: 834, height: 1194 },
  { name: 'mobile', width: 390, height: 844 },
]

const permissions = [
  'node.view', 'node.view_all', 'node.edit', 'cluster.group.read', 'cluster.group.edit',
  'cluster.file_send.execute', 'playbook.read', 'playbook.run', 'playbook.edit',
]

async function loginAsOperator(page: Page): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: 92,
      userName: 'responsive-operator',
      realName: 'Responsive Operator',
      email: 'responsive-operator@example.test',
      permissions,
    },
  })
}

async function mockGroups(page: Page): Promise<void> {
  await page.route('**/api/groups/**', route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname === '/api/groups/overview') {
      return route.fulfill(apiData({
        summary: {
          group_count: 1, healthy_group_count: 0, warning_group_count: 1, critical_group_count: 0,
          node_count: 2, online_node_count: 1, gpu_total: 8, gpu_busy: 7, active_task_count: 1,
        },
        clusters: [{
          group_id: GROUP_ID, group_name: '生产 GPU 集群', group_desc: '响应式验证集群', group_leader: 'ops-admin', health: 'warning',
          member_count: 2, online_count: 1, cpu_usage: 92, memory_usage: 78, disk_usage: 63,
          gpu_total: 8, gpu_busy: 7, warning_count: 1, maintenance_count: 0, active_task_count: 1,
          last_telemetry_at: '2026-08-13T00:00:00Z',
        }],
        attention: [{ kind: 'offline', level: 'warning', group_id: GROUP_ID, group_name: '生产 GPU 集群', count: 1, message: '1 个成员离线。' }],
      }))
    }
    if (pathname === `/api/groups/${GROUP_ID}`) {
      return route.fulfill(apiData({
        node_list: [{ uuid: NODE_UUID, online: true }, { uuid: 'responsive-node-02', online: false }],
      }))
    }
    return route.fulfill(apiData({
      list: [{ id: GROUP_ID, name: '生产 GPU 集群' }],
      currentPage: 1,
      maxPage: 1,
    }))
  })
}

async function mockNodeList(page: Page): Promise<void> {
  await page.route('**/api/nodes/?**', route => route.fulfill(apiData({
    list: [{
      uuid: NODE_UUID,
      name: 'gpu-prod-cn-east-01-with-a-long-name',
      description: '训练推理混合节点，用于验证长文本在响应式卡片中不会越界。',
      tags: ['production', 'gpu:a100', 'long-operational-tag'],
      group: '生产 GPU 集群',
      creator: 'ops-admin',
      enable_auth_restrictions: true,
      baseData: {
        online: true,
        platform: 'Linux x86_64',
        hostname: 'gpu-prod-cn-east-01.internal.example.com',
        cpu_usage: '92%',
        memory_used: '78%',
      },
    }],
    currentPage: 1,
    maxPage: 1,
  })))
}

async function mockFileDistribution(page: Page): Promise<void> {
  await page.route('**/api/files/tasks-v2**', route => route.fulfill(apiData({
    list: [{
      uuid: 'distribution-task-01',
      group: { id: GROUP_ID, name: '生产 GPU 集群' },
      receive_directory: '/opt/tenon/releases/2026-08-13/very-long-artifact-directory',
      creator: { user_name: 'ops-admin' },
      created_at: '2026-08-13T00:00:00Z',
      progress_summary: { total: 12, success: 10, failure: 1, running: 1, pending: 0 },
    }],
    currentPage: 1,
    maxPage: 1,
  })))
}

async function mockPlaybooks(page: Page): Promise<void> {
  await page.route('**/api/playbook/**', route => route.fulfill(apiData({
    list: [{
      uuid: 'playbook-deploy',
      name: '生产环境发布',
      description: '验证运行参数字段表单。',
      owner: 'ops-admin',
      steps: [{ template_uuid: 'template-deploy', params_override: {} }],
    }],
  })))
  await page.route('**/api/playbook/templates/**', route => route.fulfill(apiData({
    list: [{
      uuid: 'template-deploy', name: '部署发布包', body: 'deploy {{ release }}',
      params_schema: [
        { name: 'release', type: 'string', required: true, description: '发布版本号' },
        { name: 'retries', type: 'int', default: 2, description: '失败重试次数' },
      ],
    }],
  })))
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

test('节点列表、集群总览、文件分发和 Playbook 运行弹窗在三端无布局溢出', async ({ page }) => {
  test.setTimeout(180_000)
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await loginAsOperator(page)
  await mockGroups(page)
  await mockNodeList(page)
  await mockFileDistribution(page)
  await mockPlaybooks(page)

  for (const viewport of breakpoints) {
    await page.setViewportSize(viewport)

    await page.goto('/node_manager/nodeList')
    await expect(page.getByRole('heading', { name: '节点列表' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('gpu-prod-cn-east-01-with-a-long-name', { exact: true })).toBeVisible()
    await assertNoViewportOverflow(page, `node list / ${viewport.name}`)

    await page.getByRole('button', { name: '添加节点' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await assertNoViewportOverflow(page, `new-node dialog / ${viewport.name}`)
    await page.getByRole('button', { name: '取消' }).click()

    await page.goto(`/node_manager/cluster/workspace/overview?group_id=${GROUP_ID}`)
    await expect(page.getByRole('heading', { name: '生产 GPU 集群' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('集群资源与健康对比', { exact: true })).toBeVisible()
    await assertNoViewportOverflow(page, `cluster overview / ${viewport.name}`)

    await page.goto(`/node_manager/cluster/workspace/files?group_id=${GROUP_ID}`)
    await expect(page.getByRole('heading', { name: '文件分发' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('/opt/tenon/releases/2026-08-13/very-long-artifact-directory', { exact: true })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await assertNoViewportOverflow(page, `file distribution / ${viewport.name}`)

    await page.goto(`/node_manager/cluster/workspace/playbooks?group_id=${GROUP_ID}`)
    await expect(page.getByRole('heading', { name: '运维流程' })).toBeVisible({ timeout: 30_000 })
    await page.getByText('流程列表', { exact: true }).click()
    await page.getByRole('button', { name: '运行', exact: true }).click()
    await expect(page.getByText('运行参数', { exact: true })).toBeVisible()
    await expect(page.getByLabel('release')).toBeVisible()
    await expect(page.getByLabel('retries')).toBeVisible()
    await expect(page.locator('textarea')).toHaveCount(0)
    await assertNoViewportOverflow(page, `playbook dialog / ${viewport.name}`)
  }

  expect(pageErrors).toEqual([])
})
