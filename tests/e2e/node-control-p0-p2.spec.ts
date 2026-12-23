import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'

import { apiData, loginThroughUi } from './support/auth'
import { INSTALL_NODE_NAME, INSTALL_NODE_UUID } from './support/nodeInstallStatus'

test.setTimeout(120000)

const SCREENSHOT_DIR = process.env.CAPTURE_SCREENSHOT_DIR || ''

const ALL_PERMS = ['*']

async function mockOnlineWorkspace(page: Page) {
  await loginThroughUi(page, {
    user: {
      id: 1,
      userName: 'admin',
      realName: 'Admin',
      email: 'admin@example.test',
      permissions: ALL_PERMS,
    },
  })

  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}`, (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill(apiData({
        uuid: INSTALL_NODE_UUID,
        node_uuid: INSTALL_NODE_UUID,
        name: INSTALL_NODE_NAME,
        node_name: INSTALL_NODE_NAME,
        agent_version: '0.8.2',
        latest_agent_version: '0.9.5',
        upgrade_available: true,
        delete_state: 'active',
        effectivePermissions: ALL_PERMS,
      }))
    }
    return route.fulfill(apiData({ deleting: true, delete_state: 'uninstalling', task_id: 'uninst-1' }))
  })

  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/overview**`, (route) =>
    route.fulfill(apiData({
      base_info: {
        node_uuid: INSTALL_NODE_UUID,
        node_name: INSTALL_NODE_NAME,
        node_online: true,
        node_description: 'Production GPU worker',
        node_group_id: 1,
        node_group: 'gpu-cluster',
        node_tags: ['gpu', 'prod'],
        agent_version: '0.8.2',
        latest_agent_version: '0.9.5',
        upgrade_available: true,
        delete_state: 'active',
        safe_flags: {
          process_list: true,
          connect_terminal: true,
          file_manager: true,
          remote_desktop: true,
          docker_manager: false,
          node_upgrade: true,
        },
        node_system_info: {
          hostname: 'gpu-worker-01',
          system_type: 'Linux',
          system_version: 'Ubuntu 24.04',
          system_build_version: '6.8.0',
          system_boot_time: '2026-12-01T00:00:00Z',
          cpu_architecture: 'x86_64',
          memory_total: 68719476736,
          swap_total: 4294967296,
          core_count: 16,
          processor_count: 32,
        },
      },
      usage: {
        cpu_usage: 30,
        cpu_core: [25, 35, 30, 70],
        memory: 21474836480,
        memory_used: 31.2,
        swap: 0,
        loadavg: { one_minute: 2.4, five_minute: 2.1, fifteen_minute: 1.9 },
        disk_space: [
          { device: '/dev/nvme0n1p1', mount_point: '/', fs_type: 'ext4', total: 500000000000, used: 180000000000 },
        ],
        accelerators: [],
        timestamp: '2026-12-20T14:00:00Z',
      },
    })),
  )

  await page.route('**/api/nodes/agent-releases', (route) =>
    route.fulfill(apiData({ latest_version: '0.9.5', releases: [{ version: '0.9.5' }] })),
  )
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/delete-preflight`, (route) =>
    route.fulfill(apiData({
      node_uuid: INSTALL_NODE_UUID,
      node_name: INSTALL_NODE_NAME,
      online: true,
      delete_state: 'active',
      delete_task_id: '',
      saved_credential: { exists: true, host: '192.168.100.10', port: 22, username: 'root', auth_method: 2 },
      conflicts: [{ kind: 'maintenance_window', count: 1, label: '节点正处于维护模式窗口中' }],
      has_conflicts: true,
    })),
  )
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/install/credential`, (route) =>
    route.fulfill(apiData({ exists: true, host: '192.168.100.10', port: 22, username: 'root', auth_method: 2, host_key_sha256: 'SHA256:testfp' })),
  )
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/install/tasks**`, (route) =>
    route.fulfill(apiData({ list: [], total: 0, currentPage: 1, maxPage: 1 })),
  )
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/system-maintenance/**`, (route) => {
    const url = route.request().url()
    if (url.endsWith('/profile')) {
      return route.fulfill(apiData({ support_state: 'supported', system_maintenance_enabled: true, os_family: 'linux', pretty_name: 'Ubuntu 24.04', package_manager: 'apt-get', execution_identity: 'root', elevated: true, capabilities: ['check_system_updates'] }))
    }
    if (url.endsWith('/agent-upgrades')) {
      return route.fulfill(apiData({ items: [] }))
    }
    return route.fulfill(apiData([]))
  })
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/maintenance-mode`, (route) =>
    route.fulfill(apiData({ status: 'none' })),
  )
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/system-management/**`, (route) => {
    const url = route.request().url()
    if (url.endsWith('/capabilities')) {
      return route.fulfill(apiData({
        service_backend: 'systemd',
        service_operations: ['list', 'detail', 'start', 'stop', 'restart', 'logs'],
        firewall_backend: 'ufw',
        firewall_capabilities: ['status', 'list', 'preview', 'create'],
      }))
    }
    return route.fulfill(apiData([
      {
        operation_id: 'op-svc-list',
        domain: 'service',
        operation: 'list',
        status: 'succeeded',
        result: {
          services: [
            { id: 'nginx.service', name: 'nginx', display_name: 'Nginx HTTP Server', status: 'active', startup: 'enabled' },
            { id: 'node-client.service', name: 'node-client', display_name: 'Tenon Node Agent', status: 'active', startup: 'enabled' },
          ],
        },
      },
    ]))
  })
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/diagnostics**`, (route) => route.fulfill(apiData({ items: [] })))
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/network-diagnostics**`, (route) => route.fulfill(apiData({ items: [] })))
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/inventory**`, (route) => route.fulfill(apiData({ status: 'none', items: [] })))
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/packages**`, (route) => route.fulfill(apiData({ status: 'none', items: [] })))
  await page.route('**/api/nodes/patch-baselines**', (route) => route.fulfill(apiData({ items: [] })))
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/patch-assessments**`, (route) => route.fulfill(apiData({ items: [] })))
  await page.route('**/api/nodes/vulnerability-sources**', (route) => route.fulfill(apiData({ items: [] })))
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/vulnerabilities**`, (route) => route.fulfill(apiData({ items: [] })))
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/ws-ticket**`, (route) =>
    route.fulfill(apiData({
      ticket: 'e2e-ticket',
      ws_url: `/ws/node/live/${INSTALL_NODE_UUID}/?ticket=e2e-ticket`,
      expires_in: 30,
    })),
  )
  await page.route('**/api/auth/ws-ticket', (route) =>
    route.fulfill(apiData({ ticket: 'realtime-ticket', expires: 30 })),
  )
  await page.routeWebSocket(`**/ws/node/live/${INSTALL_NODE_UUID}/**`, () => {})
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(overflow.scrollWidth, `${label} should not overflow horizontally`).toBe(overflow.clientWidth)
}

test('P0-P2 全链路：页头升级/删除弹窗、纯本地 PTY 终端、拆分导航、服务表格与双态远程桌面', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockOnlineWorkspace(page)

  // 1. 进入节点工作台（客户端部署与更新）验证页头版本徽标、一键升级横幅与侧栏禁用提示
  await page.goto(`/node_manager/node?panel=install&uuid=${INSTALL_NODE_UUID}`)
  await expect(page.getByTestId('header-upgrade-badge')).toBeVisible()
  await expect(page.getByTestId('agent-upgrade-banner')).toBeVisible()
  await expect(page.getByTestId('safe-flags-hidden-hint')).toBeVisible()
  await assertNoHorizontalOverflow(page, 'desktop install')
  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-p0-install-upgrade.png'), fullPage: false })
  }

  // 2. 验证纯本地 PTY 终端（无 SSH 密码/主机表单）
  await page.locator('[data-operation-id="terminal"]').click()
  await expect(page.getByTestId('terminal-launch-card')).toBeVisible()
  await expect(page.getByTestId('terminal-connect')).toBeVisible()
  await assertNoHorizontalOverflow(page, 'desktop terminal')
  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-p0-local-pty.png'), fullPage: false })
  }

  // 3. 验证拆分后的「诊断与日志」与「资产与安全」Tab
  await page.locator('[data-operation-id="diagnostics-logs"]').click()
  await expect(page.getByTestId('diagnostics-logs-panel')).toBeVisible()
  await page.locator('[data-operation-id="assets-security"]').click()
  await expect(page.getByTestId('assets-security-panel')).toBeVisible()

  // 4. 验证拆分后的「服务」与「防火墙」工作台
  await page.locator('[data-operation-id="services"]').click()
  await expect(page.getByText('Nginx HTTP Server')).toBeVisible()
  await assertNoHorizontalOverflow(page, 'desktop services')
  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-p1-system-management.png'), fullPage: false })
  }
  await page.locator('[data-operation-id="firewall"]').click()
  await assertNoHorizontalOverflow(page, 'desktop firewall')

  // 5. 验证重构后的双态「远程桌面」连接卡片（切换 VNC 隐藏用户名/域）
  await page.locator('[data-operation-id="remote-desktop"]').click()
  await expect(page.getByTestId('remote-desktop-connect-card')).toBeVisible()
  await page.getByRole('button', { name: 'VNC' }).click()
  await assertNoHorizontalOverflow(page, 'desktop remote-desktop')
  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-p1-remote-desktop.png'), fullPage: false })
  }

  // 6. 从页头更多菜单打开 DeleteNodeDialog，验证预检冲突软拦截与卸载选项
  await page.getByTestId('header-more-menu').click()
  await page.getByText('删除节点').click()
  await expect(page.getByTestId('delete-node-dialog')).toBeVisible()
  await expect(page.getByText('节点正处于维护模式窗口中')).toBeVisible()
  await expect(page.getByTestId('delete-node-confirm')).toBeDisabled()
  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-p0-delete-dialog.png'), fullPage: false })
  }
  await page.keyboard.press('Escape')

  // 7. 移动端视口无横向溢出校验
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/node_manager/node?panel=install&uuid=${INSTALL_NODE_UUID}`)
  await expect(page.getByTestId('agent-upgrade-banner')).toBeVisible()
  await assertNoHorizontalOverflow(page, 'mobile install')

  expect(pageErrors).toEqual([])
})
