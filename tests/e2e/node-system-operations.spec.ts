import { expect, test, type Page } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

const NODE_UUID = 'node-e2e-1'
const NODE_NAME = 'E2E Node'

async function seedAuthenticatedUser(page: Page, permissions = [
  'node.view', 'node.view_all', 'node.power.reboot', 'node.power.shutdown',
  'node.maintenance.read', 'node.maintenance.execute', 'node.maintenance.manage',
  'node.diagnostics.read', 'node.diagnostics.execute', 'node.diagnostics.download',
  'node.logs.read', 'node.logs.export', 'node.inventory.read', 'node.inventory.collect',
  'node.patch.read', 'node.patch.manage', 'node.vulnerability.read', 'node.vulnerability.source.manage',
  'cluster.maintenance.execute',
]): Promise<void> {
  await loginThroughUi(page, {
    user: {
    id: 31,
    userName: 'node-operator',
    realName: 'Node Operator',
    email: 'node-operator@example.test',
    enable2FA: true,
    isNewUser: false,
    permissions,
    },
  })
  await page.route(`**/api/nodes/${NODE_UUID}`, route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname !== `/api/nodes/${NODE_UUID}`) return route.fallback()
    return route.fulfill(apiData({
      node_uuid: NODE_UUID,
      node_name: NODE_NAME,
      effectivePermissions: permissions,
    }))
  })
  await page.route('**/api/auth/ws-ticket**', route => route.fulfill(apiData({ ticket: 'node-control-ticket', expires: 30 })))
}

async function mockNodeControlWebSocket(page: Page): Promise<void> {
  const overviewData = {
    base_info: {
      node_description: null,
      node_hostname: 'e2e-host',
      node_memory_total: 16 * 1024 * 1024 * 1024,
      node_name: NODE_NAME,
      node_swap_total: 0,
      node_system_boot_time: '2026-07-15T00:00:00Z',
      node_system_build_version: 'test',
      node_system_type: 'Linux',
      node_system_version: 'test',
      node_group: 'E2E Cluster',
      node_group_id: 7,
      node_tags: [],
      node_uuid: NODE_UUID,
      node_online: true,
      node_system_info: {
        hostname: 'e2e-host',
        cpu_architecture: 'x86_64',
        system_type: 'Linux',
        core_count: 4,
        memory_total: 16 * 1024 * 1024 * 1024,
      },
    },
    usage: {
      cpu_usage: 1,
      cpu_core: [],
      memory: 1,
      disk_space: [],
      disk_io: [],
      network_io: [],
      accelerators: [],
      timestamp: '2026-07-15T00:00:00Z',
    },
  }
  await page.route(`**/api/nodes/${NODE_UUID}/ws-ticket**`, route => route.fulfill(apiData({
    ticket: 'node-live-ticket',
    ws_url: `/ws/node/live/${NODE_UUID}/?ticket=node-live-ticket`,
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

test('节点系统操作在真实页面要求高风险确认且只提交固定协议字段', async ({ page }) => {
  let submittedPayload: Record<string, unknown> | null = null
  await seedAuthenticatedUser(page)
  await mockNodeControlWebSocket(page)
  await page.route(`**/api/nodes/${NODE_UUID}/system-operations/summary`, route => route.fulfill(apiData({
    online: true,
    running_task_count: 0,
    system_operation_enabled: true,
  })))
  await page.route(`**/api/nodes/${NODE_UUID}/system-operations`, async route => {
    submittedPayload = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill(apiData({
      operation_id: 'op-e2e-1',
      operation: 'shutdown',
      status: 'sent',
      source: 'api',
      force: false,
    }))
  })

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await expect(page.getByRole('heading', { name: NODE_NAME })).toBeVisible()
  await expect(page.getByTestId('header-power-menu')).toBeVisible()
  await page.getByTestId('header-power-menu').click()
  await page.getByTestId('header-power-shutdown').click()
  await expect(page.getByText('关闭节点', { exact: true }).last()).toBeVisible()
  await expect(page.getByText('关机后平台无法自行启动该节点。')).toBeVisible()

  const confirmButton = page.getByRole('button', { name: '确认关机' })
  await expect(confirmButton).toBeDisabled()
  await page.getByLabel('输入节点名称以确认').fill('other-node')
  await expect(confirmButton).toBeDisabled()
  expect(submittedPayload).toBeNull()
  await page.getByLabel('操作原因（可选）').fill('  测试维护  ')
  await page.getByLabel('输入节点名称以确认').fill(NODE_NAME)
  await expect(confirmButton).toBeEnabled()
  await confirmButton.click()

  await expect.poll(() => submittedPayload).not.toBeNull()
  expect(submittedPayload).toMatchObject({ operation: 'shutdown', reason: '测试维护' })
  expect(Object.keys(submittedPayload || {}).sort()).toEqual(['idempotency_key', 'operation', 'reason'])
})

test('节点系统维护页通过预检创建结构化任务且不提交命令文本', async ({ page }) => {
  let submittedPayload: Record<string, unknown> | null = null
  const maintenanceRequests: string[] = []
  const preflightPayloads: Record<string, unknown>[] = []
  let allowPreflight = false
  page.on('request', request => {
    if (request.url().includes('system-maintenance')) maintenanceRequests.push(request.url())
  })
  await seedAuthenticatedUser(page)
  await mockNodeControlWebSocket(page)
  await page.route(`**/api/nodes/${NODE_UUID}/system-maintenance/profile**`, route => route.fulfill(apiData({
    support_state: 'supported', system_maintenance_enabled: true, product_name: 'Ubuntu', pretty_name: 'Ubuntu 24.04 LTS', version: '24.04',
    package_manager: 'apt-get', execution_identity: 'root', elevated: true, reboot_required: false,
    capabilities: ['check_system_updates', 'upgrade_all_packages'],
  })))
  await page.route(`**/api/nodes/${NODE_UUID}/system-maintenance/preflight**`, async route => {
    const payload = route.request().postDataJSON() as Record<string, unknown>
    preflightPayloads.push(payload)
    expect(Object.keys(payload).sort()).toEqual(['idempotency_key', 'operation'])
    expect(payload.operation).toBe('upgrade_all_packages')
    await route.fulfill(apiData({ ok: allowPreflight, risk_level: 'medium', blockers: allowPreflight ? [] : [{ message: '存在未完成任务，不能升级' }], requires_confirmation: true, requires_approval: false }))
  })
  await page.route(`**/api/nodes/${NODE_UUID}/system-maintenance/operations**`, async route => {
    if (route.request().method() === 'GET') return route.fulfill(apiData([]))
    submittedPayload = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({ operation_id: 'maintenance-e2e-1', operation: 'upgrade_all_packages', status: 'running', risk_level: 'medium' }))
  })

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await expect(page.getByRole('heading', { name: NODE_NAME })).toBeVisible()
  await page.getByRole('button', { name: '软件更新', exact: true }).click()
  await expect.poll(() => maintenanceRequests.length).toBeGreaterThan(0)
  expect(maintenanceRequests[0]).toContain(`/api/nodes/${NODE_UUID}/system-maintenance/profile`)
  const upgrade = page.getByTestId('maint-upgrade-all')
  await expect(upgrade).toBeVisible()
  // Unlike a read-only update scan, a mutating upgrade must pass preflight.
  await upgrade.click()
  await expect(page.getByText('存在未完成任务，不能升级', {exact:true}).first()).toBeVisible()
  expect(preflightPayloads).toHaveLength(1)
  expect(submittedPayload).toBeNull()
  allowPreflight = true
  await upgrade.click()
  const confirm = page.locator('[data-test="server-confirm-dialog"]')
  await expect(confirm.getByText('确认全部升级', {exact:true})).toBeVisible()
  expect(preflightPayloads).toHaveLength(2)
  expect(submittedPayload).toBeNull()
  await confirm.getByRole('button', {name:'确定', exact:true}).click()
  await expect.poll(() => submittedPayload).not.toBeNull()
  expect(submittedPayload).toEqual(preflightPayloads[1])
  expect(submittedPayload).toMatchObject({operation:'upgrade_all_packages'})
  expect(Object.keys(submittedPayload || {}).sort()).toEqual(['idempotency_key', 'operation'])
  expect(JSON.stringify(submittedPayload)).not.toMatch(/shell|powershell|command/i)
})

test('节点维护页展示诊断与资产面板，并以冻结 DTO 请求进入维护模式', async ({ page }) => {
  let maintenancePayload: Record<string, unknown> | null = null
  await seedAuthenticatedUser(page)
  await mockNodeControlWebSocket(page)
  await page.route(`**/api/nodes/${NODE_UUID}/system-maintenance/profile**`, route => route.fulfill(apiData({
    support_state: 'supported', system_maintenance_enabled: true, product_name: 'Ubuntu', pretty_name: 'Ubuntu 24.04 LTS', version: '24.04',
    package_manager: 'apt-get', execution_identity: 'root', elevated: true, reboot_required: false,
    capabilities: ['check_system_updates'],
  })))
  await page.route(`**/api/nodes/${NODE_UUID}/system-maintenance/operations**`, route => route.fulfill(apiData([])))
  await page.route(`**/api/nodes/${NODE_UUID}/maintenance-mode`, async route => {
    if (route.request().method() === 'GET') return route.fulfill(apiData({ status: 'none' }))
    maintenancePayload = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({
      window_id: '4d68d7e0-6ed8-401a-a249-3a47ce41567f', status: 'waiting_approval',
      reason: '内核安全更新', drain_status: 'requested', expires_at: '2026-07-16T10:00:00Z',
    }))
  })

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await page.getByRole('button', { name: '软件更新', exact: true }).click()
  await expect(page.getByText('节点维护模式', { exact: true })).toBeVisible()
  await expect(page.getByRole('tab', { name: '保护规则', exact: true })).toBeVisible()
  await page.locator('[data-operation-id="diagnostics-logs"]').click()
  for (const title of ['系统日志', '网络诊断', '诊断包']) {
    await expect(page.getByRole('tab', { name: title, exact: true })).toBeVisible()
  }
  await page.locator('[data-operation-id="assets-security"]').click()
  for (const title of ['硬件与 GPU', '软件包清单', '补丁合规', 'SBOM 与漏洞']) {
    await expect(page.getByRole('tab', { name: title, exact: true })).toBeVisible()
  }
  await page.locator('[data-operation-id="system-maintenance"]').click()

  await page.getByTestId('open-maintenance-mode-dialog').click()
  const enterDialog = page.getByTestId('enter-maintenance-dialog')
  await enterDialog.getByLabel('维护原因').fill('内核安全更新')
  await enterDialog.getByRole('button', { name: '进入维护模式', exact: true }).click()

  await expect.poll(() => maintenancePayload).not.toBeNull()
  expect(maintenancePayload).toMatchObject({
    reason: '内核安全更新', duration_minutes: 120, task_strategy: 'drain',
  })
  expect(Object.keys(maintenancePayload || {}).sort()).toEqual([
    'duration_minutes', 'idempotency_key', 'reason', 'task_strategy',
  ])
})

test('网络诊断页面仅以固定 HTTPS HEAD DTO 提交主机和端口', async ({ page }) => {
  let submittedPayload: Record<string, unknown> | null = null
  await seedAuthenticatedUser(page)
  await mockNodeControlWebSocket(page)
  await page.route(`**/api/nodes/${NODE_UUID}/network-diagnostics`, async route => {
    submittedPayload = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({
      run_id: '89b2d7e0-6ed8-401a-a249-3a47ce41567f', request_id: 'd8a18ba1-1cea-43d7-81b0-a3c4fe8e90f7',
      node_uuid: NODE_UUID, kind: 'https', target: 'example.com', port: 443, timeout_seconds: 5,
      status: 'sent', result: {}, error_code: '', error_message: '', created_at: '', sent_at: '', completed_at: null,
    }))
  })

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await page.locator('[data-operation-id="diagnostics-logs"]').click()
  await page.getByRole('tab', { name: '网络诊断', exact: true }).click()
  await page.getByLabel('探测类型').press('ArrowDown')
  await page.getByText('HTTPS HEAD', { exact: true }).last().click()
  await page.getByLabel('域名或主机').fill('example.com')
  await page.getByLabel('端口').fill('443')
  await page.getByRole('button', { name: '开始诊断', exact: true }).click()

  await expect.poll(() => submittedPayload).not.toBeNull()
  expect(submittedPayload).toMatchObject({ kind: 'https', target: 'example.com', port: 443, timeout_seconds: 5 })
  expect(Object.keys(submittedPayload || {}).sort()).toEqual(['idempotency_key', 'kind', 'port', 'target', 'timeout_seconds'])
  expect(JSON.stringify(submittedPayload)).not.toMatch(/url|path|header|body|redirect|command|shell/i)
})

test('网络诊断页面以受限 NTP DTO 提交主机且不暴露端口', async ({ page }) => {
  let submittedPayload: Record<string, unknown> | null = null
  await seedAuthenticatedUser(page)
  await mockNodeControlWebSocket(page)
  await page.route(`**/api/nodes/${NODE_UUID}/network-diagnostics`, async route => {
    submittedPayload = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({
      run_id: 'a9b2d7e0-6ed8-401a-a249-3a47ce41567f', request_id: 'b8a18ba1-1cea-43d7-81b0-a3c4fe8e90f7',
      node_uuid: NODE_UUID, kind: 'ntp', target: 'ntp.example.com', port: 0, timeout_seconds: 5,
      status: 'succeeded', result: { ntp_offset_ms: 12, ntp_stratum: 2 }, error_code: '', error_message: '', created_at: '', sent_at: '', completed_at: '',
    }))
  })

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await page.locator('[data-operation-id="diagnostics-logs"]').click()
  await page.getByRole('tab', { name: '网络诊断', exact: true }).click()
  await page.getByLabel('探测类型').press('ArrowDown')
  await page.getByText('NTP 时间偏差', { exact: true }).last().click()
  await page.getByLabel('域名或主机').fill('ntp.example.com')
  await expect(page.getByLabel('端口')).toHaveCount(0)
  await page.getByRole('button', { name: '开始诊断', exact: true }).click()

  await expect.poll(() => submittedPayload).not.toBeNull()
  expect(submittedPayload).toMatchObject({ kind: 'ntp', target: 'ntp.example.com', port: 0, timeout_seconds: 5 })
  expect(Object.keys(submittedPayload || {}).sort()).toEqual(['idempotency_key', 'kind', 'port', 'target', 'timeout_seconds'])
  expect(JSON.stringify(submittedPayload)).not.toMatch(/url|path|header|body|redirect|command|shell/i)
})

test('维护模式可通过受限时长 DTO 延期', async ({ page }) => {
  let extendPayload: Record<string, unknown> | null = null
  await seedAuthenticatedUser(page)
  await mockNodeControlWebSocket(page)
  await page.route(`**/api/nodes/${NODE_UUID}/system-maintenance/profile**`, route => route.fulfill(apiData({
    support_state: 'supported', system_maintenance_enabled: true, product_name: 'Ubuntu', pretty_name: 'Ubuntu 24.04 LTS', version: '24.04',
    package_manager: 'apt-get', execution_identity: 'root', elevated: true, reboot_required: false, capabilities: ['check_system_updates'],
  })))
  await page.route(`**/api/nodes/${NODE_UUID}/system-maintenance/operations**`, route => route.fulfill(apiData([])))
  const activeWindow = {
      window_id: '4d68d7e0-6ed8-401a-a249-3a47ce41567f', status: 'expired', reason: '内核安全更新',
      drain_status: 'drained', expires_at: '2026-07-16T10:00:00Z',
  }
  await page.route(`**/api/nodes/${NODE_UUID}/maintenance-mode`, route => route.fulfill(apiData(activeWindow)))
  await page.route(`**/api/nodes/${NODE_UUID}/maintenance-mode/**/extend`, async route => {
    extendPayload = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData(activeWindow))
  })

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await page.getByRole('button', { name: '软件更新', exact: true }).click()
  await page.getByRole('button', { name: '延长维护', exact: true }).click()
  const extendDialog = page.getByTestId('extend-maintenance-dialog')
  await expect(extendDialog.getByLabel('延长时长（分钟）')).toBeVisible()
  await extendDialog.getByLabel('延长时长（分钟）').fill('90')
  await extendDialog.getByRole('button', { name: '延长维护', exact: true }).click()

  await expect.poll(() => extendPayload).not.toBeNull()
  expect(extendPayload).toEqual({ duration_minutes: 90 })
})

test('节点资产面板通过共享 API 查看硬件与软件包历史快照', async ({ page }) => {
  const requestedHistory: string[] = []
  let inventoryCollectionPayload: Record<string, unknown> | null = null
  let packageCollectionPayload: Record<string, unknown> | null = null
  await seedAuthenticatedUser(page)
  await mockNodeControlWebSocket(page)
  await page.route(`**/api/nodes/${NODE_UUID}/system-maintenance/profile**`, route => route.fulfill(apiData({
    support_state: 'supported', system_maintenance_enabled: true, product_name: 'Ubuntu', pretty_name: 'Ubuntu 24.04 LTS', version: '24.04',
    package_manager: 'apt-get', execution_identity: 'root', elevated: true, reboot_required: false, capabilities: ['check_system_updates'],
  })))
  await page.route(`**/api/nodes/${NODE_UUID}/system-maintenance/operations**`, route => route.fulfill(apiData([])))
  await page.route(`**/api/nodes/${NODE_UUID}/maintenance-mode`, route => route.fulfill(apiData({ status: 'none' })))
  await page.route(`**/api/nodes/${NODE_UUID}/inventory/history/history-old`, route => {
    requestedHistory.push(route.request().url())
    return route.fulfill(apiData({
      snapshot_id: 'history-old', inventory: { hostname: 'e2e-host', kernel: '6.7' }, changes: [],
    }))
  })
  await page.route(`**/api/nodes/${NODE_UUID}/inventory/history`, route => route.fulfill(apiData({ items: [
    { snapshot_id: 'inventory-current', content_sha256: 'a'.repeat(64), collected_at: '2026-07-16T00:00:00Z', is_current: true, change_count: 1, maintenance_related_changes: 1 },
    { snapshot_id: 'history-old', content_sha256: 'b'.repeat(64), collected_at: '2026-07-15T00:00:00Z', is_current: false, change_count: 1, maintenance_related_changes: 0 },
  ] })))
  await page.route(`**/api/nodes/${NODE_UUID}/inventory`, route => {
    if (route.request().method() === 'POST') {
      inventoryCollectionPayload = route.request().postDataJSON() as Record<string, unknown>
      return route.fulfill(apiData({ request_id: 'c4b2d7e0-6ed8-401a-a249-3a47ce41567f' }))
    }
    return route.fulfill(apiData({
      snapshot_id: 'inventory-current', collected_at: '2026-07-16T00:00:00Z', inventory: { hostname: 'e2e-host', kernel: '6.8' }, changes: [],
    }))
  })
  await page.route(`**/api/nodes/${NODE_UUID}/inventory/packages/history/package-old`, route => {
    requestedHistory.push(route.request().url())
    return route.fulfill(apiData({
      snapshot_id: 'package-old', platform: 'linux', package_manager: 'apt-get',
      packages: [{ name: 'bash', version: '5.2', source: 'apt-get' }], changes: [],
    }))
  })
  await page.route(`**/api/nodes/${NODE_UUID}/inventory/packages/history`, route => route.fulfill(apiData({ items: [
    { snapshot_id: 'package-current', content_sha256: 'c'.repeat(64), collected_at: '2026-07-16T00:00:00Z', is_current: true, package_count: 1, change_count: 1, maintenance_related_changes: 1, truncated: false },
    { snapshot_id: 'package-old', content_sha256: 'd'.repeat(64), collected_at: '2026-07-15T00:00:00Z', is_current: false, package_count: 1, change_count: 0, maintenance_related_changes: 0, truncated: false },
  ] })))
  await page.route(`**/api/nodes/${NODE_UUID}/inventory/packages`, route => {
    if (route.request().method() === 'POST') {
      packageCollectionPayload = route.request().postDataJSON() as Record<string, unknown>
      return route.fulfill(apiData({ request_id: 'd4b2d7e0-6ed8-401a-a249-3a47ce41567f' }))
    }
    return route.fulfill(apiData({
      snapshot_id: 'package-current', platform: 'linux', package_manager: 'apt-get',
      packages: [{ name: 'bash', version: '5.3', source: 'apt-get' }], changes: [],
    }))
  })

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await page.locator('[data-operation-id="assets-security"]').click()
  await expect(page.getByRole('tab', { name: '硬件与 GPU', exact: true })).toBeVisible()
  await expect(page.getByText('历史快照：2；维护关联差异：1', { exact: true }).filter({ visible: true })).toHaveCount(1)
  await page.getByTestId('inventory-history-select').click()
  await page.getByRole('listbox', {name:'历史快照', exact:true}).getByRole('option').filter({hasNotText:'最新'}).click()
  await expect(page.getByTestId('inventory-historical-banner')).toBeVisible()
  await expect(page.getByText('6.7', { exact: true })).toBeVisible()
  await page.getByTestId('inventory-collect').click()
  await expect.poll(() => inventoryCollectionPayload).not.toBeNull()
  await page.getByRole('tab', { name: '软件包清单', exact: true }).click()
  await expect(page.getByText('历史快照：2；维护关联差异：1', { exact: true }).filter({visible:true})).toHaveCount(1)
  await page.getByTestId('package-history-select').click()
  await page.getByRole('listbox', {name:'历史快照', exact:true}).getByRole('option').filter({hasNotText:'最新'}).click()
  await expect(page.getByText('5.2', { exact: true })).toBeVisible()
  await page.getByTestId('package-inventory-collect').click()
  await expect.poll(() => packageCollectionPayload).not.toBeNull()
  expect(inventoryCollectionPayload).toEqual({ idempotency_key: expect.any(String) })
  expect(packageCollectionPayload).toEqual({ idempotency_key: expect.any(String) })

  expect(requestedHistory).toEqual([
    expect.stringContaining(`/api/nodes/${NODE_UUID}/inventory/history/history-old`),
    expect.stringContaining(`/api/nodes/${NODE_UUID}/inventory/packages/history/package-old`),
  ])
})

test('仅有节点查看权限的用户不会加载受限运维与诊断面板', async ({ page }) => {
  await seedAuthenticatedUser(page, ['node.view'])
  await mockNodeControlWebSocket(page)

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await expect(page.getByRole('heading', { name: NODE_NAME })).toBeVisible()
  await expect(page.getByRole('button', { name: '软件更新', exact: true })).toHaveCount(0)

  await expect(page.getByText('节点维护模式', { exact: true })).toHaveCount(0)
  await expect(page.getByText('网络诊断', { exact: true })).toHaveCount(0)
  await expect(page.getByText('节点诊断包', { exact: true })).toHaveCount(0)
  await expect(page.getByText('硬件与系统信息', { exact: true })).toHaveCount(0)
  await expect(page.getByText('漏洞扫描', { exact: true })).toHaveCount(0)
})

test('节点运维页在移动端可用，并能通过真实主题开关进入暗色模式', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await seedAuthenticatedUser(page)
  await mockNodeControlWebSocket(page)

  await page.goto(`/node_manager/node#${NODE_UUID}`)
  await expect(page.getByRole('heading', { name: NODE_NAME })).toBeVisible()
  await page.getByTestId('mobile-operation-select').selectOption('system-maintenance')
  await expect(page.getByText('节点维护模式', { exact: true })).toBeVisible()
  await page.getByTestId('mobile-operation-select').selectOption('diagnostics-logs')
  await expect(page.getByRole('tab', { name: '网络诊断', exact: true })).toBeVisible()
  await expect(page.locator('.v-application')).toHaveClass(/v-theme--light/)

  await page.locator('[data-test="user-info-menu-button"]').click()
  await page.locator('[data-test="user-info-menu-list"] [data-test="header-theme-action"]').click()
  await page.locator('[data-test="theme-option-dark"]').click()
  await expect(page.locator('.v-application')).toHaveClass(/v-theme--dark/)
  await expect(page.getByRole('tab', { name: '网络诊断', exact: true })).toBeVisible()
  await page.getByTestId('mobile-operation-select').selectOption('system-maintenance')
  await expect(page.getByText('节点维护模式', { exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320)
})
