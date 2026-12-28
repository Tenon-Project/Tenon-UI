import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'

import { apiData, loginThroughUi } from './support/auth'

test.setTimeout(120000)

const SCREENSHOT_DIR = process.env.CAPTURE_SCREENSHOT_DIR || ''

const UNINIT_NODE_UUID = '11111111-2222-4333-8444-555555555551'
const ONLINE_NODE_UUID = '11111111-2222-4333-8444-555555555552'
const CREATED_NODE_UUID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1'

const SAMPLE_NODE_LIST = [
  {
    uuid: UNINIT_NODE_UUID,
    name: 'edge-pending-01',
    description: '等待首次部署的边缘节点',
    group: 'prod-edge',
    tags: ['edge'],
    enable_auth_restrictions: false,
    baseData: {
      online: false,
      platform: '未知',
      hostname: '未知',
      cpu_usage: '--',
      memory_used: '--',
      storage_used: '--',
    },
  },
  {
    uuid: ONLINE_NODE_UUID,
    name: 'core-worker-01',
    description: '在线核心节点',
    group: 'core',
    tags: ['prod'],
    enable_auth_restrictions: false,
    agent_version: '0.2.0',
    baseData: {
      online: true,
      platform: 'Linux',
      hostname: 'core-worker-01',
      cpu_usage: '18%',
      memory_used: '42%',
      storage_used: '31%',
    },
  },
]

const SAMPLE_MANUAL_GUIDE = {
  node_uuid: CREATED_NODE_UUID,
  node_name: 'gpu-edge-01',
  target_os: 'linux',
  target_arch: 'x86_64',
  install_dir: '/opt/tenon-node',
  server_connection: {
    server_host: 'panel.example.test',
    server_port: 443,
    enable_SSL: true,
    origin: 'https://panel.example.test',
  },
  safe_config: {
    connect_terminal: true,
    docker_manager: false,
  },
  config_toml: `[server]\nserver_host = "panel.example.test"\nserver_port = 443\nenable_SSL = true\nnode_uuid = "${CREATED_NODE_UUID}"\nclient_token = "secret-token-sample"\n\n[safe]\nconnect_terminal = true\ndocker_manager = false\n`,
  panel_ca_pem: '',
  artifacts_available: true,
  artifact_version: '0.2.0',
  available_targets: [
    { os: 'linux', arch: 'x86_64', version: '0.2.0' },
    { os: 'linux', arch: 'aarch64', version: '0.2.0' },
    { os: 'windows', arch: 'x86_64', version: '0.2.0' },
  ],
  commands: {
    write_config: 'sudo mkdir -p /opt/tenon-node && sudo install -m 600 config.toml /opt/tenon-node/config.toml',
    install: 'curl -fsSL https://panel.example.test/api/nodes/install/artifacts/install.sh | sudo bash -s -- --config /opt/tenon-node/config.toml',
    verify: 'sudo systemctl status tenon-node --no-pager',
  },
  warnings: [],
}

interface WizardApiTracker {
  validateNamesCalls: string[][]
  addNodeCalls: Array<Record<string, unknown>>
  probeCalls: Array<Record<string, unknown>>
  startInstallCalls: Array<Record<string, unknown>>
  batchInstallCalls: Array<Record<string, unknown>>
  manualGuideCalls: Array<Record<string, unknown>>
  failNextInstallStart: boolean
}

async function setupNodeListMocks(
  page: Page,
  permissions: string[],
): Promise<WizardApiTracker> {
  const tracker: WizardApiTracker = {
    validateNamesCalls: [],
    addNodeCalls: [],
    probeCalls: [],
    startInstallCalls: [],
    batchInstallCalls: [],
    manualGuideCalls: [],
    failNextInstallStart: false,
  }

  await loginThroughUi(page, {
    user: {
      id: 101,
      userName: 'wizard-tester',
      realName: 'Wizard Tester',
      email: 'wizard@example.test',
      permissions,
    },
  })

  await page.route('**/api/nodes**', async route => {
    const req = route.request()
    const pathname = new URL(req.url()).pathname
    if (pathname !== '/api/nodes' && pathname !== '/api/nodes/') return route.fallback()
    if (req.method() === 'GET') {
      return route.fulfill(apiData({
        list: SAMPLE_NODE_LIST,
        currentPage: 1,
        maxPage: 1,
        total: SAMPLE_NODE_LIST.length,
        summary: { total: 2, online: 1, offline: 0, uninitialized: 1, warning: 0 },
      }))
    }
    if (req.method() === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>
      tracker.addNodeCalls.push(body)
      return route.fulfill(apiData({
        node_uuid: CREATED_NODE_UUID,
        node_name: body.node_name || 'gpu-edge-01',
        token: 'secret-token-sample',
        deploy_ticket: 'deploy-ticket-e2e-1',
      }))
    }
    return route.fallback()
  })
  await page.route('**/api/groups**', route => route.fulfill(apiData({
    list: [
      { group_id: 1, group_name: 'prod-edge' },
      { group_id: 2, group_name: 'core' },
    ],
    total: 2,
    currentPage: 1,
    maxPage: 1,
  })))
  await page.route('**/api/nodes/agent-releases**', route => route.fulfill(apiData({
    releases: [{ version: '0.2.0' }],
  })))
  await page.route('**/api/nodes/install/safe-config-schema**', route => route.fulfill(apiData({
    defaults: { process_list: true, file_manager: true, file_manager_read: true },
    presets: {
      minimal: { process_list: true, file_manager: true, file_manager_read: true },
      standard_ops: {
        process_list: true,
        process_kill: true,
        connect_terminal: true,
        execute_command: true,
        download_file: true,
        file_manager: true,
        file_manager_read: true,
        file_manager_write: true,
        file_manager_upload: true,
      },
      docker_host: {
        process_list: true,
        file_manager: true,
        file_manager_read: true,
        docker_manager: true,
        docker_image_manage: true,
        docker_container_manage: true,
        docker_network_manage: true,
        docker_volume_manage: true,
      },
    },
  })))
  await page.route('**/api/nodes/validate-names**', async route => {
    const body = route.request().postDataJSON() as { names?: string[] }
    const names = Array.isArray(body?.names) ? body.names : []
    tracker.validateNamesCalls.push(names)
    return route.fulfill(apiData({
      duplicates: [],
      invalid: {},
    }))
  })
  await page.route('**/api/nodes/install/probe**', async route => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    tracker.probeCalls.push(body)
    return route.fulfill(apiData({
      ok: true,
      host: (body.ssh as Record<string, unknown>)?.host ?? '10.20.30.40',
      port: 22,
      username: 'root',
      os: 'linux',
      arch: 'x86_64',
      host_key_sha256: 'SHA256:wizardPinnedFingerprint0123456789',
      latency_ms: 14,
      privilege_status: 'root',
      artifact_available: true,
      artifact_version: '0.2.0',
    }))
  })
  await page.route('**/api/nodes/install/batch**', async route => {
    const body = route.request().postDataJSON() as { nodes?: Array<{ node_name: string; ssh?: { host?: string } }> }
    tracker.batchInstallCalls.push(body as Record<string, unknown>)
    const items = (body.nodes || []).map((n, idx) => ({
      node_name: n.node_name,
      node_uuid: `batch-uuid-${idx + 1}`,
      task_id: `batch-task-${idx + 1}`,
      status: 'running',
      target_host: n.ssh?.host || '',
      error: '',
    }))
    return route.fulfill(apiData({
      batch_id: 'batch-e2e-001',
      tasks: items,
      sse_path: '/api/nodes/installs/streams/tasks/sse?batch_id=batch-e2e-001',
      sse_purpose: 'node_install_tasks',
    }))
  })
  await page.route('**/api/auth/ws-ticket', route => route.fulfill(apiData({
    ticket: 'e2e-sse-ticket',
    expires_in: 30,
  })))
  await page.route('**/api/nodes/installs/streams/tasks/sse**', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: ': connected\n\n',
  }))
  await page.route(`**/api/nodes/${CREATED_NODE_UUID}/install/manual-guide**`, async route => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    tracker.manualGuideCalls.push(body)
    return route.fulfill(apiData(SAMPLE_MANUAL_GUIDE))
  })
  await page.route(`**/api/nodes/${CREATED_NODE_UUID}/install`, async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    const body = route.request().postDataJSON() as Record<string, unknown>
    tracker.startInstallCalls.push(body)
    if (tracker.failNextInstallStart) {
      tracker.failNextInstallStart = false
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ status: 0, message: 'SSH 认证失败：密码错误' }),
      })
    }
    return route.fulfill(apiData({
      task_id: 'task-e2e-001',
      sse_path: '',
      sse_purpose: '',
    }))
  })
  await page.route(`**/api/nodes/${CREATED_NODE_UUID}/install/tasks/**`, route => route.fulfill(apiData({
    task_id: 'task-e2e-001',
    node_uuid: CREATED_NODE_UUID,
    node_name: 'gpu-edge-01',
    action: 1,
    status: 2,
    target_host: '10.20.30.40',
    target_os: 'linux',
    target_arch: 'x86_64',
    created_at: '2026-12-28T04:00:00Z',
    progress: { current: 2, total: 6 },
    logs: [
      { sequence: 1, step: 'queued', level: 'info', message: '安装任务已创建', created_at: '2026-12-28T04:00:00Z' },
      { sequence: 2, step: 'prepare', level: 'info', message: '建立 SSH 连接 10.20.30.40:22', created_at: '2026-12-28T04:00:02Z' },
    ],
  })))
  await page.route(`**/api/nodes/${CREATED_NODE_UUID}/install/credential**`, route => route.fulfill(apiData({ exists: false })))

  await page.goto('/node_manager/nodeList')
  return tracker
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(dims.scrollWidth, `${label} should not overflow horizontally`).toBeLessThanOrEqual(dims.clientWidth + 1)
}

test('单节点 3 步向导：IP↔SSH 联动、连接测试固定指纹、失败恢复不重复建节点与手动部署闭环', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', err => pageErrors.push(err.message))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 1440, height: 900 })

  const tracker = await setupNodeListMocks(page, [
    'node.view', 'node.view_all', 'node.create', 'node.edit', 'node.credential.reset',
  ])

  // 未初始化节点卡片直接展示「部署客户端」按钮
  await expect(page.getByTestId('node-card-deploy-client')).toBeVisible()
  await assertNoHorizontalOverflow(page, 'node list desktop dark')

  // 打开添加节点 3 步向导
  await page.locator('.tools-bar__add').click()
  await expect(page.getByTestId('add-node-wizard')).toBeVisible()
  await expect(page.getByTestId('step-node-info-single')).toBeVisible()

  // Step 1: 填写名称 + 启用 IP 限制 (10.20.30.40)
  await page.getByTestId('single-node-name-input').locator('input').fill('gpu-edge-01')
  await page.getByTestId('single-node-auth-switch').locator('input').click()
  // 选择「限制IP地址」(method = 2，非「限制IP地址段」)
  await page.getByTestId('single-node-security').locator('.v-select').click()
  await page.getByRole('option', { name: '限制IP地址', exact: true }).click()
  await page.getByTestId('single-node-auth-value').locator('input').fill('10.20.30.40')

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'wizard-step1-single-dark.png'), animations: 'disabled' })
  }

  // 进入 Step 2：验证 SSH 主机已自动联动填充为 10.20.30.40
  await page.getByTestId('wizard-next-btn').click()
  await expect(page.getByTestId('step-deploy-config')).toBeVisible()
  expect(tracker.validateNamesCalls).toEqual([['gpu-edge-01']])

  const sshForm = page.getByTestId('ssh-connection-form')
  await expect(sshForm.locator('input').first()).toHaveValue('10.20.30.40')

  // 选中 Docker 宿主机预设并输入 SSH 密码后测试连接（且不得误跳「自定义」展开手风琴）
  await page.getByTestId('safe-preset-docker_host').click()
  await expect(page.getByTestId('safe-preset-docker_host')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('safe-config-custom-panel')).toHaveCount(0)
  await sshForm.locator('input[type="password"]').first().fill('Secret#2026')
  await page.getByTestId('ssh-probe-btn').click()
  await expect(page.getByTestId('ssh-probe-result')).toBeVisible()
  await expect(page.getByTestId('ssh-probe-result')).toContainText('linux/x86_64')
  expect(tracker.probeCalls).toHaveLength(1)

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'wizard-step2-ssh-probed-dark.png'), animations: 'disabled' })
  }

  // 故意让首次安装启动失败 -> 进入 Step 3 恢复界面，节点只创建一次
  tracker.failNextInstallStart = true
  await page.getByTestId('add-node-submit-btn').click()
  await expect(page.getByTestId('wizard-install-recovery')).toBeVisible()
  await expect(page.getByTestId('wizard-install-recovery')).toContainText('SSH 认证失败')
  expect(tracker.addNodeCalls).toHaveLength(1)
  expect(tracker.startInstallCalls).toHaveLength(1)

  // 验证 pinned host_key_sha256 与 docker_manager 随请求下发
  expect(tracker.startInstallCalls[0]).toMatchObject({
    enable_docker: true,
    safe_config: expect.objectContaining({ docker_manager: true }),
    ssh: expect.objectContaining({
      host: '10.20.30.40',
      host_key_sha256: 'SHA256:wizardPinnedFingerprint0123456789',
    }),
  })

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'wizard-step3-recovery-dark.png'), animations: 'disabled' })
  }

  // 恢复界面一键切换为手动部署 -> 直接用已有节点 + deploy_ticket 展示手动引导（不重复创建节点！）
  await page.getByTestId('wizard-switch-manual-btn').click()
  await expect(page.getByTestId('manual-deploy-guide')).toBeVisible()
  await expect(page.getByTestId('manual-copy-install-cmd-btn')).toBeVisible()
  expect(tracker.addNodeCalls).toHaveLength(1)
  expect(tracker.manualGuideCalls).toHaveLength(1)
  expect(tracker.manualGuideCalls[0]).toMatchObject({ deploy_ticket: 'deploy-ticket-e2e-1' })

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'wizard-step3-manual-dark.png'), animations: 'disabled' })
  }

  // 切换到 config.toml 预览标签
  await page.getByTestId('manual-tab-config').click()
  await expect(page.getByTestId('manual-config-toml')).toContainText('client_token = "secret-token-sample"')

  expect(pageErrors).toEqual([])
})

test('仅有 node.create（无 node.edit）的受限创建者在 Step 2 自动禁用 SSH 策略并回退手动部署', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', err => pageErrors.push(err.message))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 1440, height: 900 })

  await setupNodeListMocks(page, ['node.view', 'node.create'])
  await page.locator('.tools-bar__add').click()
  await page.getByTestId('single-node-name-input').locator('input').fill('creator-only-01')
  await page.getByTestId('wizard-next-btn').click()

  await expect(page.getByTestId('step-deploy-config')).toBeVisible()
  await expect(page.getByTestId('deploy-strategy-ssh')).toBeDisabled()
  await expect(page.getByTestId('deploy-manual-section')).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('批量添加向导：快捷生成表格 + 批量 SSH 下发 + Step 3 SSE 实时看板', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', err => pageErrors.push(err.message))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 1440, height: 900 })

  const tracker = await setupNodeListMocks(page, [
    'node.view', 'node.view_all', 'node.create', 'node.edit',
  ])

  await page.locator('.tools-bar__add').click()
  await expect(page.getByTestId('add-node-wizard')).toBeVisible()

  // 切换批量添加，使用快捷生成器生成 3 台节点 + IP 规则
  await page.getByTestId('wizard-tab-multiple').click()
  await expect(page.getByTestId('batch-quick-generator')).toBeVisible()
  await page.getByTestId('batch-gen-name-pattern').locator('input').fill('edge-{n}')
  await page.getByTestId('batch-gen-count').locator('input').fill('3')
  await page.getByTestId('batch-gen-host-pattern').locator('input').fill('10.0.1.{ip}')
  await page.getByTestId('batch-generate-btn').click()

  await expect(page.getByTestId('batch-preview-table')).toBeVisible()
  await expect(page.locator('[data-testid^="batch-row-"]')).toHaveCount(3)

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'wizard-step1-batch-dark.png'), animations: 'disabled' })
  }

  // 进入 Step 2 填写共享 SSH 凭据并提交批量安装
  await page.getByTestId('wizard-next-btn').click()
  await expect(page.getByTestId('step-deploy-config')).toBeVisible()
  await page.getByTestId('ssh-connection-form').locator('input[type="password"]').first().fill('BatchPass#1')
  await page.getByTestId('add-node-submit-btn').click()

  await expect(page.getByTestId('batch-install-board')).toBeVisible()
  expect(tracker.batchInstallCalls).toHaveLength(1)
  expect((tracker.batchInstallCalls[0].nodes as unknown[]).length).toBe(3)

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'wizard-step3-batch-board-dark.png'), animations: 'disabled' })
  }

  expect(pageErrors).toEqual([])
})

test('权限收敛与移动端适配：operator 隐藏添加按钮但可部署客户端，390px 视口无溢出', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', err => pageErrors.push(err.message))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })

  // operator 仅有 node.edit，无 node.create
  await setupNodeListMocks(page, ['node.view', 'node.view_all', 'node.edit'])

  await expect(page.locator('.tools-bar__add')).toHaveCount(0)
  await expect(page.getByTestId('node-card-deploy-client')).toBeVisible()
  await assertNoHorizontalOverflow(page, 'node list mobile operator')

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'node-list-mobile-operator-light.png'), animations: 'disabled' })
  }

  // 点击未初始化节点「部署客户端」应直接跳转到控制页安装面板
  await page.getByTestId('node-card-deploy-client').click()
  await expect(page).toHaveURL(new RegExp(`/node_manager/node\\?panel=install(?:&uuid=|#)${UNINIT_NODE_UUID}$`))
  expect(pageErrors).toEqual([])
})

test('移动端深色模式下 3 步向导无横向溢出', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', err => pageErrors.push(err.message))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 390, height: 844 })

  await setupNodeListMocks(page, ['node.view', 'node.view_all', 'node.create', 'node.edit'])

  await page.locator('.tools-bar__add').click()
  await expect(page.getByTestId('add-node-wizard')).toBeVisible()
  await assertNoHorizontalOverflow(page, 'wizard step1 mobile')

  await page.getByTestId('single-node-name-input').locator('input').fill('mobile-node-01')
  await page.getByTestId('wizard-next-btn').click()
  await expect(page.getByTestId('step-deploy-config')).toBeVisible()
  await assertNoHorizontalOverflow(page, 'wizard step2 mobile')

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'wizard-step2-mobile-dark.png'), animations: 'disabled' })
  }

  expect(pageErrors).toEqual([])
})
