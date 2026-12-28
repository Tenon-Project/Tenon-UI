import { expect, test, type Locator, type Page } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

const GROUP_ID = 7
const GROUP_NAME = '生产集群'
const NODE_UUID = 'cross-device-node-01'

const viewports = [
  { name: 'desktop', width: 1440, height: 960, nodeNavigation: 'desktop', workspaceNavigation: 'rail' },
  { name: 'tablet', width: 834, height: 1194, nodeNavigation: 'desktop', workspaceNavigation: 'select' },
  { name: 'mobile', width: 390, height: 844, nodeNavigation: 'select', workspaceNavigation: 'select' },
] as const

const operatorPermissions = [
  'node.view',
  'node.view_all',
  'node.create',
  'node.edit',
  'cluster.group.read',
  'cluster.group.edit',
  'cluster.command.read',
  'cluster.command.execute',
  'cluster.task.manage',
  'cluster.file_send.execute',
  'playbook.read',
  'playbook.run',
  'playbook.edit',
  'cluster.action.execute',
  'cluster.maintenance.read',
  'cluster.maintenance.execute',
  'drift.read',
  'cluster.federation.read',
  'cluster.federation.write',
  'cluster.federation.execute',
  'node.telemetry.read',
  'node.alarm.read',
  'node.alarm.manage',
  'node.process.read',
  'node.process.kill',
  'node.terminal.connect',
  'node.file.list',
  'node.file.read',
  'node.file.write',
  'node.remote_desktop',
  'node.docker.read',
  'node.docker.write',
  'node.maintenance.read',
  'node.maintenance.execute',
  'node.maintenance.manage',
  'node.service.read',
  'node.firewall.read',
  'node.logs.read',
  'node.diagnostics.read',
  'node.inventory.read',
  'node.patch.read',
  'node.vulnerability.read',
  'node.access.manage',
  'node.system_user.view',
  'node.system_user.manage',
  'node.storage.read',
]

const workspaceOverview = {
  summary: {
    group_count: 1,
    healthy_group_count: 0,
    warning_group_count: 1,
    critical_group_count: 0,
    node_count: 2,
    online_node_count: 1,
    gpu_total: 8,
    gpu_busy: 5,
    active_task_count: 2,
  },
  clusters: [{
    group_id: GROUP_ID,
    group_name: GROUP_NAME,
    group_desc: '三端操作验证集群',
    group_leader: 'cross-device-operator',
    health: 'warning',
    member_count: 2,
    online_count: 1,
    cpu_usage: 62,
    memory_usage: 54,
    disk_usage: 47,
    gpu_total: 8,
    gpu_busy: 5,
    warning_count: 1,
    maintenance_count: 0,
    active_task_count: 2,
    last_telemetry_at: '2026-08-13T00:00:00Z',
  }],
  attention: [{
    kind: 'offline',
    level: 'warning',
    group_id: GROUP_ID,
    group_name: GROUP_NAME,
    count: 1,
    message: '1 个成员离线，需确认调度范围。',
  }],
}

async function loginAsCrossDeviceOperator(page: Page): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: 93,
      userName: 'cross-device-operator',
      realName: 'Cross Device Operator',
      email: 'cross-device-operator@example.test',
      permissions: operatorPermissions,
    },
  })
}

async function mockNodeAndClusterApi(page: Page): Promise<void> {
  await page.route('**/api/groups/**', route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname === '/api/groups/overview') {
      return route.fulfill(apiData(workspaceOverview))
    }
    if (pathname === `/api/groups/${GROUP_ID}`) {
      return route.fulfill(apiData({
        group_id: GROUP_ID,
        group_name: GROUP_NAME,
        node_list: [
          { uuid: NODE_UUID, name: '生产节点一号', online: true },
          { uuid: 'cross-device-node-02', name: '生产节点二号', online: false },
        ],
      }))
    }
    if (pathname === `/api/groups/${GROUP_ID}/resolved-nodes`) {
      return route.fulfill(apiData({
        nodes: [{ uuid: NODE_UUID, name: '生产节点一号', online: true }],
      }))
    }
    return route.fulfill(apiData({
      list: [{
        id: GROUP_ID,
        name: GROUP_NAME,
        group_id: GROUP_ID,
        group_name: GROUP_NAME,
        group_desc: '三端操作验证集群',
      }],
      currentPage: 1,
      maxPage: 1,
    }))
  })

  await page.route('**/api/nodes/**', route => {
    const pathname = new URL(route.request().url()).pathname
    const nodes = [{
      uuid: NODE_UUID,
      name: '生产节点一号',
      description: '用于桌面、平板和手机的真实界面回归。',
      tags: ['production', 'linux'],
      group: GROUP_NAME,
      creator: 'cross-device-operator',
      enable_auth_restrictions: true,
      baseData: {
        online: true,
        platform: 'Linux x86_64',
        hostname: 'node-01.example.test',
        cpu_usage: '62%',
        memory_used: '54%',
        memory_total: 16 * 1024 * 1024 * 1024,
        core_count: 4,
        storage_used: '47%',
        gpu_count: 4,
        gpu_usage: '58%',
        network_received: 3 * 1024 * 1024 * 1024,
        network_sent: 512 * 1024 * 1024,
        last_telemetry_at: '2026-08-13T00:00:00Z',
      },
      warning_count: 1,
    }]

    if (pathname === '/api/nodes/base-list') {
      return route.fulfill(apiData({ list: nodes, currentPage: 1, maxPage: 1, summary: { total: 1, online: 1, offline: 0, uninitialized: 0, warning: 1 } }))
    }
    if (pathname === '/api/nodes/validate-names') {
      return route.fulfill(apiData({ duplicates: [], invalid: {} }))
    }
    if (pathname === '/api/nodes/install/safe-config/schema') {
      return route.fulfill(apiData({ presets: {} }))
    }
    if (pathname === '/api/nodes/agent-releases') {
      return route.fulfill(apiData({ releases: [] }))
    }
    if (pathname === `/api/nodes/${NODE_UUID}`) {
      return route.fulfill(apiData(nodes[0]))
    }
    return route.fulfill(apiData({ list: nodes, currentPage: 1, maxPage: 1, summary: { total: 1, online: 1, offline: 0, uninitialized: 0, warning: 1 } }))
  })

  await page.route('**/api/group-tasks/**', route => route.fulfill(apiData({
    list: [],
    currentPage: 1,
    maxPage: 1,
  })))

  await page.route('**/api/files/tasks-v2**', route => route.fulfill(apiData({
    list: [],
    currentPage: 1,
    maxPage: 1,
  })))

  await page.route('**/api/playbook/**', route => route.fulfill(apiData({
    list: [{
      uuid: 'cross-device-playbook',
      name: '发布应用',
      description: '三端弹窗验证剧本。',
      owner: 'cross-device-operator',
      steps: [{ template_uuid: 'cross-device-template', params_override: {} }],
    }],
  })))
  await page.route('**/api/playbook/templates/**', route => route.fulfill(apiData({
    list: [{
      uuid: 'cross-device-template',
      name: '发布模板',
      body: 'deploy {{ release }}',
      params_schema: [{ name: 'release', type: 'string', required: true }],
    }],
  })))

  await page.route('**/api/execute/actions/**', route => route.fulfill(apiData({ list: [] })))
  await page.route('**/api/cluster-maintenance-runs/**', route => route.fulfill(apiData({ list: [] })))
  await page.route('**/api/drift/**', route => route.fulfill(apiData({
    list: [], currentPage: 1, maxPage: 1, data: { list: [], currentPage: 1, maxPage: 1 },
  })))
  await page.route('**/api/groups/federations/**', route => route.fulfill(apiData({ list: [] })))
  await page.route('**/api/execute/**', route => route.fulfill(apiData({ list: [], currentPage: 1, maxPage: 1 })))
}

async function mockNodeControl(page: Page): Promise<void> {
  const overviewData = {
    base_info: {
      node_description: '跨设备浏览器验证节点',
      node_hostname: 'node-01.example.test',
      node_memory_total: 16 * 1024 * 1024 * 1024,
      node_name: '生产节点一号',
      node_swap_total: 0,
      node_system_boot_time: '2026-08-13T00:00:00Z',
      node_system_build_version: 'test',
      node_system_type: 'Linux',
      node_system_version: 'test',
      node_group: GROUP_NAME,
      node_group_id: GROUP_ID,
      node_tags: ['production'],
      node_uuid: NODE_UUID,
      node_online: true,
      // The real overview authorizes visible operations only when the Agent
      // explicitly advertises the corresponding safe capability.
      safe_flags: { process_list: true, connect_terminal: true, file_manager: true, remote_desktop: true, docker_manager: true },
      node_system_info: {
        hostname: 'node-01.example.test',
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
      timestamp: '2026-08-13T00:00:00Z',
    },
  }
  await page.route(`**/api/nodes/${NODE_UUID}`, route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname !== `/api/nodes/${NODE_UUID}`) return route.fallback()
    return route.fulfill(apiData({
      node_uuid: NODE_UUID,
      node_name: '生产节点一号',
      effectivePermissions: operatorPermissions,
    }))
  })
  await page.route(`**/api/nodes/${NODE_UUID}/ws-ticket**`, route => route.fulfill(apiData({
    ticket: 'cross-device-node-ticket',
    ws_url: `/ws/node/live/${NODE_UUID}/?ticket=cross-device-node-ticket`,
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

async function assertNoHorizontalOrTextOverflow(page: Page, label: string, scope: Locator = page.locator('.v-application')): Promise<void> {
  const rootMetrics = await page.locator('html').evaluate(element => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }))
  expect(rootMetrics.scrollWidth, `${label}: 页面不应出现水平滚动`).toBeLessThanOrEqual(rootMetrics.clientWidth + 1)

  const textSelector = [
    'h1',
    'h2',
    'h3',
    'button',
    'label',
    '.v-label',
    '.v-card-title',
    '.v-card-subtitle',
    '.cluster-workspace__phase',
  ].join(', ')
  const overflowedText = await scope.locator(textSelector).evaluateAll(elements => elements.flatMap(element => {
    if (!(element instanceof HTMLElement) || element.getClientRects().length === 0 || element.clientWidth === 0) return []
    const style = getComputedStyle(element)
    if (style.textOverflow === 'ellipsis') return []
    if (element.scrollWidth <= element.clientWidth + 1) return []
    return [{
      text: (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100),
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }]
  }))
  expect(overflowedText, `${label}: 可见文字不应超出其容器`).toEqual([])
}

async function navigateWorkspace(page: Page, routeName: string, label: RegExp, navigation: 'rail' | 'select'): Promise<void> {
  // crossfade 过渡期间新旧导航并存，先等待工作区收敛到单实例再交互。
  await expect(page.locator('.cluster-workspace')).toHaveCount(1)
  if (navigation === 'rail') {
    await page.getByRole('navigation', { name: '集群工作区功能' }).getByRole('button', { name: label }).click()
  } else {
    await page.locator('#cluster-workspace-section').selectOption(routeName)
  }
}

async function selectNodeOperation(page: Page, operationId: 'terminal' | 'files', navigation: 'desktop' | 'select'): Promise<void> {
  if (navigation === 'desktop') {
    await page.locator(`[data-operation-id="${operationId}"]`).click()
  } else {
    await page.getByTestId('mobile-operation-select').selectOption(operationId)
  }
  await expect(page).toHaveURL(new RegExp(`/node_manager/node\\?panel=${operationId}&uuid=${NODE_UUID}$`))
}

async function assertAllNodePanelsReachable(page: Page, navigation: 'desktop' | 'select'): Promise<void> {
  const operations = [
    'overview', 'performance', 'events', 'alarm-rules', 'processes', 'terminal',
    'files', 'remote-desktop', 'containers', 'install', 'system-maintenance', 'services', 'firewall',
  ] as const
  for (const operationId of operations) {
    if (navigation === 'desktop') await page.locator(`[data-operation-id="${operationId}"]`).click()
    else await page.getByTestId('mobile-operation-select').selectOption(operationId)
    await expect(page).toHaveURL(new RegExp(`/node_manager/node\\?panel=${operationId}&uuid=${NODE_UUID}$`))
    // 面板标题不再重复渲染（左侧导航的选中态已表达当前位置），
    // 改用工作区舞台的激活标识断言当前功能已切换到位。
    await expect(page.getByTestId('node-workspace-stage')).toHaveAttribute('data-active-operation', operationId)
  }
}

async function assertAllWorkspaceRoutesReachable(page: Page, navigation: 'rail' | 'select'): Promise<void> {
  const sections = [
    ['groups', /集群与成员/], ['execution', /命令执行/], ['actions', /集群动作/], ['playbooks', /运维流程/],
    ['files', /文件分发/], ['tasks', /计划任务/], ['maintenance', /滚动维护/], ['drift', /配置核查/], ['federations', /多集群协同/],
  ] as const
  for (const [routeName, label] of sections) {
    await navigateWorkspace(page, routeName, label, navigation)
    // 开发服务器首次按需编译路由 chunk 可能超过默认 10s，这里只放宽等待，不放宽断言目标。
    await expect(page).toHaveURL(new RegExp(`/node_manager/cluster/workspace/[^?]+\\?group_id=${GROUP_ID}$`), { timeout: 30_000 })
    // crossfade 过渡期间新旧视图并存，等待过渡收敛到单一内容容器。
    await expect(page.locator('.cluster-workspace__content')).toHaveCount(1)
    await expect(page.locator('.cluster-workspace__content')).toBeVisible()
  }
}

test.describe('节点与集群跨设备 UI 回归', () => {
  test.setTimeout(180_000)

  test('节点列表、添加节点和批量添加在三端可操作且无溢出', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await loginAsCrossDeviceOperator(page)
    await mockNodeAndClusterApi(page)

    for (const viewport of viewports) {
      await page.setViewportSize(viewport)
      await page.goto('/node_manager/nodeList')

      await expect(page.getByRole('heading', { name: '节点列表' })).toBeVisible()
      await expect(page.getByText('生产节点一号', { exact: true })).toBeVisible()
      await expect(page.locator('.tools-bar__add')).toHaveAccessibleName('添加节点')
      await page.locator('.tools-bar__add').click()

      const addNodeDialog = page.getByRole('dialog')
      await expect(addNodeDialog).toBeVisible()
      await expect(addNodeDialog.getByText('添加节点', { exact: true })).toBeVisible()
      await addNodeDialog.getByRole('tab', { name: '批量添加' }).click()
      await expect(addNodeDialog.getByTestId('step-node-info-batch')).toBeVisible()
      await assertNoHorizontalOrTextOverflow(page, `节点批量添加 / ${viewport.name}`, addNodeDialog)

      await addNodeDialog.getByRole('button', { name: '取消' }).click()
      await expect(addNodeDialog).toBeHidden()
      await assertNoHorizontalOrTextOverflow(page, `节点列表 / ${viewport.name}`)
    }

    expect(pageErrors).toEqual([])
  })

  test('添加节点高级选项开关用主题色区分开与关', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await loginAsCrossDeviceOperator(page)
    await mockNodeAndClusterApi(page)

    await page.setViewportSize(viewports[0])
    await page.goto('/node_manager/nodeList')
    await expect(page.getByRole('heading', { name: '节点列表' })).toBeVisible()
    await expect(page.getByText('生产节点一号', { exact: true })).toBeVisible()
    await page.locator('.tools-bar__add').click()

    const addNodeDialog = page.getByRole('dialog')
    await addNodeDialog.getByTestId('single-node-name-input').locator('input').fill('cross-device-new-node')
    await addNodeDialog.getByTestId('wizard-next-btn').click()

    const sshForm = addNodeDialog.getByTestId('ssh-connection-form')
    await expect(sshForm).toBeVisible()
    await sshForm.getByTestId('ssh-more-options-toggle').click()

    const advancedGroup = sshForm.getByTestId('ssh-more-options-body')
    await expect(advancedGroup).toBeVisible()
    const switches = sshForm.locator('.v-switch')
    await expect(switches).toHaveCount(5)
    // 五个真实开关的默认值与当前安全/安装策略一致（首次连接信任内联开关 + 4 个高级选项开关）。
    await expect(sshForm.getByRole('checkbox', { name: '允许未知主机' })).not.toBeChecked()
    await expect(advancedGroup.getByRole('checkbox', { name: /鉴权成功后保存 SSH 登录凭证/ })).toBeChecked()
    await expect(advancedGroup.getByRole('checkbox', { name: /配置 SSH 登录密钥/ })).toBeChecked()
    await expect(advancedGroup.getByRole('checkbox', { name: '自动提权到 root 安装' })).toBeChecked()
    await expect(advancedGroup.getByRole('checkbox', { name: /Docker/ })).not.toBeChecked()

    for (let index = 0; index < 5; index += 1) {
      const control = switches.nth(index)
      const track = control.locator('.v-switch__track')
      const input = control.locator('input[type="checkbox"]')
      if (await input.isChecked()) await input.click()
      await expect(input).not.toBeChecked()
      await expect(track).not.toHaveClass(/bg-primary/)
      const offColor = await track.evaluate(element => getComputedStyle(element).backgroundColor)

      await input.click()
      await expect(input).toBeChecked()
      await expect(track).toHaveClass(/bg-primary/)
      await expect
        .poll(() => track.evaluate(element => getComputedStyle(element).backgroundColor))
        .not.toBe(offColor)
    }

    expect(pageErrors).toEqual([])
  })

  test('自动安装表单不常驻二次验证输入，SSH 字段等宽排布', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await loginAsCrossDeviceOperator(page)
    await mockNodeAndClusterApi(page)

    await page.setViewportSize(viewports[0])
    await page.goto('/node_manager/nodeList')
    await expect(page.getByText('生产节点一号', { exact: true })).toBeVisible()
    await page.locator('.tools-bar__add').click()

    const addNodeDialog = page.getByRole('dialog')
    await addNodeDialog.getByTestId('single-node-name-input').locator('input').fill('cross-device-new-node')
    await addNodeDialog.getByTestId('wizard-next-btn').click()

    const sshGroup = addNodeDialog.getByTestId('ssh-connection-form')
    await expect(sshGroup).toBeVisible()
    await expect(addNodeDialog.getByLabel('验证码')).toHaveCount(0)

    // Compare complete field surfaces, not the inner input (password includes an eye icon).
    const fieldBox = (label: RegExp) => sshGroup.getByRole('textbox', { name: label }).locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " v-field " )][1]').boundingBox()
    const hostBox = await fieldBox(/目标主机/)
    const portBox = await sshGroup.getByLabel(/端口/).locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " v-field " )][1]').boundingBox()
    const usernameBox = await fieldBox(/用户名/)
    const passwordBox = await fieldBox(/^密码/)
    expect(hostBox && portBox && usernameBox && passwordBox).toBeTruthy()
    // 第一行：主机 > 端口，且主机、端口、用户名水平齐平
    expect(hostBox!.width).toBeGreaterThan(portBox!.width)
    expect(Math.abs(hostBox!.y - portBox!.y)).toBeLessThan(4)
    expect(Math.abs(portBox!.y - usernameBox!.y)).toBeLessThan(4)
    expect(usernameBox!.x).toBeGreaterThan(portBox!.x)
    // 第二行：密码框与外层表单右边界对齐且不溢出
    const formBox = await sshGroup.boundingBox()
    expect(formBox).toBeTruthy()
    expect(usernameBox!.x + usernameBox!.width).toBeLessThanOrEqual(formBox!.x + formBox!.width + 1)
    expect(passwordBox!.x + passwordBox!.width).toBeLessThanOrEqual(formBox!.x + formBox!.width + 1)
    expect(Math.abs((usernameBox!.x + usernameBox!.width) - (passwordBox!.x + passwordBox!.width))).toBeLessThan(4)

    expect(pageErrors).toEqual([])
  })

  test('节点控制、集群概览、命令、文件和 Playbook 在三端的可见导航可用', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await loginAsCrossDeviceOperator(page)
    await mockNodeAndClusterApi(page)
    await mockNodeControl(page)

    for (const viewport of viewports) {
      await page.setViewportSize(viewport)
      await page.goto(`/node_manager/node#${NODE_UUID}`)
      await expect(page.getByRole('heading', { name: '生产节点一号' })).toBeVisible()

      if (viewport.nodeNavigation === 'desktop') {
        await expect(page.locator('.node-operation-navigation__desktop')).toBeVisible()
      } else {
        await expect(page.getByTestId('mobile-operation-select')).toBeVisible()
      }
      await selectNodeOperation(page, 'terminal', viewport.nodeNavigation)
      await expect(page.getByRole('region', { name: '终端' })).toBeVisible()
      await selectNodeOperation(page, 'files', viewport.nodeNavigation)
      await expect(page.getByRole('region', { name: '文件管理' })).toBeVisible()
      await assertNoHorizontalOrTextOverflow(page, `节点控制 / ${viewport.name}`)
      if (viewport.name === 'desktop') await assertAllNodePanelsReachable(page, viewport.nodeNavigation)

      await page.goto(`/node_manager/cluster/workspace/overview?group_id=${GROUP_ID}`)
      await expect(page.locator('.cluster-workspace__identity h1')).toHaveText(GROUP_NAME)
      if (viewport.workspaceNavigation === 'rail') {
        await expect(page.getByRole('navigation', { name: '集群工作区功能' })).toBeVisible()
      } else {
        await expect(page.locator('#cluster-workspace-section')).toBeVisible()
      }
      await assertNoHorizontalOrTextOverflow(page, `集群概览 / ${viewport.name}`)

      await navigateWorkspace(page, 'clusterExecution', /命令执行/, viewport.workspaceNavigation)
      await expect(page).toHaveURL(new RegExp(`/node_manager/cluster/workspace/execution\\?group_id=${GROUP_ID}$`), { timeout: 30_000 })
      await expect(page.locator('.cluster-run-workspace')).toBeVisible()
      await assertNoHorizontalOrTextOverflow(page, `集群命令 / ${viewport.name}`)

      await navigateWorkspace(page, 'clusterFileSend', /文件分发/, viewport.workspaceNavigation)
      await expect(page).toHaveURL(new RegExp(`/node_manager/cluster/workspace/files\\?group_id=${GROUP_ID}$`), { timeout: 30_000 })
      await expect(page.getByRole('heading', { name: '文件分发' })).toBeVisible()
      await page.getByLabel('目标目录').fill('/srv/release')
      await assertNoHorizontalOrTextOverflow(page, `文件分发 / ${viewport.name}`)

      await navigateWorkspace(page, 'playbooks', /运维流程/, viewport.workspaceNavigation)
      await expect(page).toHaveURL(new RegExp(`/node_manager/cluster/workspace/playbooks\\?group_id=${GROUP_ID}$`), { timeout: 30_000 })
      await expect(page.getByRole('heading', { name: '运维流程' })).toBeVisible()
      await page.getByText('流程列表', { exact: true }).click()
      await page.getByRole('button', { name: '运行', exact: true }).click()
      const runDialog = page.getByRole('dialog')
      await expect(runDialog.getByText('运行参数', { exact: true })).toBeVisible()
      await runDialog.getByLabel('release').fill('v2026.08.13')
      await assertNoHorizontalOrTextOverflow(page, `Playbook 运行弹窗 / ${viewport.name}`, runDialog)
      await runDialog.getByRole('button', { name: '取消' }).click()

      if (viewport.name === 'desktop') await assertAllWorkspaceRoutesReachable(page, viewport.workspaceNavigation)
      await assertNoHorizontalOrTextOverflow(page, `集群全部工作区路由 / ${viewport.name}`)
    }

    expect(pageErrors).toEqual([])
  })

  test('创建集群与创建集群任务弹窗在三端可见可输入且无溢出', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await loginAsCrossDeviceOperator(page)
    await mockNodeAndClusterApi(page)

    for (const viewport of viewports) {
      await page.setViewportSize(viewport)
      await page.goto(`/node_manager/cluster/workspace/groups?group_id=${GROUP_ID}`)
      await expect(page.getByRole('heading', { name: '集群与成员' })).toBeVisible()
      await page.getByRole('button', { name: '创建集群' }).click()

      const createGroupDialog = page.locator('[data-test="create-group-dialog"]')
      await expect(createGroupDialog).toBeVisible()
      await createGroupDialog.getByLabel('集群名').fill(`边缘集群-${viewport.name}`)
      await assertNoHorizontalOrTextOverflow(page, `创建集群弹窗 / ${viewport.name}`, createGroupDialog)
      await createGroupDialog.getByRole('button', { name: '取消' }).click()
      await expect(createGroupDialog).toBeHidden()

      await page.goto(`/node_manager/cluster/workspace/tasks?group_id=${GROUP_ID}`)
      await expect(page.getByRole('heading', { name: '集群任务' })).toBeVisible()
      await page.getByRole('button', { name: '新建集群任务' }).click()

      const createTaskDialog = page.locator('.cluster-task-dialog__card')
      await expect(createTaskDialog).toBeVisible()
      await expect(createTaskDialog.getByText('添加集群任务', { exact: true })).toBeVisible()
      await createTaskDialog.getByLabel('任务名称').fill(`巡检-${viewport.name}`)
      await assertNoHorizontalOrTextOverflow(page, `创建集群任务弹窗 / ${viewport.name}`, createTaskDialog)
      await createTaskDialog.getByRole('button', { name: '取消' }).click()
      await expect(createTaskDialog).toBeHidden()
      await assertNoHorizontalOrTextOverflow(page, `集群任务 / ${viewport.name}`)
    }

    expect(pageErrors).toEqual([])
  })
})
