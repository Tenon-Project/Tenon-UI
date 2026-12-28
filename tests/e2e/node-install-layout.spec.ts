import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'

import { apiData, loginThroughUi } from './support/auth'
import {
  INSTALL_NODE_NAME,
  INSTALL_NODE_UUID,
  installOperatorPermissions,
  mockOfflineNode,
  type InstallApiState,
} from './support/nodeInstallStatus'

test.setTimeout(120000)

const SCREENSHOT_DIR = process.env.CAPTURE_SCREENSHOT_DIR || ''

const SAMPLE_CREDENTIAL = {
  exists: true,
  host: '192.168.100.10',
  port: 22,
  username: 'fsj',
  auth_method: 2,
  host_key_sha256: 'SHA256:p/9PQX9v/SkQX0rvq29+94RHCVRrHfvVYE1DwDu/uhU',
  updated_at: '2026-12-20T00:16:46+08:00',
}

const SAMPLE_TASKS = [
  {
    task_id: 'task-ok-01',
    node_uuid: INSTALL_NODE_UUID,
    node_name: INSTALL_NODE_NAME,
    action: 1,
    status: 3,
    target_host: '192.168.100.10',
    target_os: 'linux',
    target_arch: 'x86_64',
    worker_task_id: 'worker-91af2c',
    error_message: '',
    created_at: '2026-12-20T00:16:44+08:00',
    finished_at: '2026-12-20T00:17:10+08:00',
    logs: [
      { sequence: 1, step: 'prepare', level: 'info', message: '建立 SSH 连接 192.168.100.10:22', created_at: '2026-12-20T00:16:45+08:00', progress_current: 1, progress_total: 4 },
      { sequence: 2, step: 'download_binary', level: 'info', message: '下载客户端程序包 linux/x86_64', created_at: '2026-12-20T00:16:52+08:00', progress_current: 2, progress_total: 4 },
      { sequence: 3, step: 'run_install_script', level: 'info', message: '安装 systemd 服务并启动', created_at: '2026-12-20T00:17:04+08:00', progress_current: 3, progress_total: 4 },
      { sequence: 4, step: 'complete', level: 'info', message: '节点客户端安装完成并已上线', created_at: '2026-12-20T00:17:10+08:00', progress_current: 4, progress_total: 4 },
    ],
  },
  {
    task_id: 'task-fail-02',
    node_uuid: INSTALL_NODE_UUID,
    node_name: INSTALL_NODE_NAME,
    action: 1,
    status: 4,
    target_host: '192.168.100.10',
    target_os: 'linux',
    target_arch: 'x86_64',
    worker_task_id: 'worker-82de10',
    error_message: '安装脚本失败，退出码 1',
    created_at: '2026-12-19T21:55:56+08:00',
    finished_at: '2026-12-19T21:56:12+08:00',
    logs: [
      { sequence: 1, step: 'prepare', level: 'info', message: '建立 SSH 连接 192.168.100.10:22', created_at: '2026-12-19T21:55:57+08:00', progress_current: 1, progress_total: 4 },
      { sequence: 2, step: 'failed', level: 'error', message: '安装脚本失败，退出码 1', created_at: '2026-12-19T21:56:12+08:00', progress_current: 2, progress_total: 4 },
    ],
  },
  {
    task_id: 'task-fail-03',
    node_uuid: INSTALL_NODE_UUID,
    node_name: INSTALL_NODE_NAME,
    action: 1,
    status: 4,
    target_host: '192.168.100.10',
    target_os: 'linux',
    target_arch: 'x86_64',
    worker_task_id: 'worker-73ab04',
    error_message: '安装脚本失败，退出码 1',
    created_at: '2026-12-19T21:15:01+08:00',
    finished_at: '2026-12-19T21:15:20+08:00',
    logs: [],
  },
]

async function setupRichInstallPage(page: Page) {
  await loginThroughUi(page, {
    user: {
      id: 91,
      userName: 'install-layout-user',
      realName: 'Install Layout',
      email: 'install-layout@example.test',
      permissions: installOperatorPermissions,
    },
  })
  const state: InstallApiState = { latestTask: SAMPLE_TASKS[0] }
  await mockOfflineNode(page, { permissions: installOperatorPermissions, state, reported: false })

  const installBase = `/api/nodes/${INSTALL_NODE_UUID}/install`
  await page.route(`**${installBase}/credential`, route => route.fulfill(apiData(SAMPLE_CREDENTIAL)))
  await page.route(`**${installBase}/tasks**`, route => {
    const url = new URL(route.request().url())
    const suffix = url.pathname.slice(installBase.length)
    if (suffix === '/tasks') {
      return route.fulfill(apiData({ list: SAMPLE_TASKS, total: SAMPLE_TASKS.length, currentPage: 1, maxPage: 1 }))
    }
    const taskId = decodeURIComponent(suffix.slice('/tasks/'.length))
    const found = SAMPLE_TASKS.find(item => item.task_id === taskId) || SAMPLE_TASKS[0]
    return route.fulfill(apiData(found))
  })
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(overflow.scrollWidth, `${label} should not overflow horizontally`).toBe(overflow.clientWidth)
}

test('桌面深色模式下远程安装页结构清晰、双栏对齐且交互正常', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', err => pageErrors.push(err.message))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await setupRichInstallPage(page)

  await page.goto(`/node_manager/node?panel=install&uuid=${INSTALL_NODE_UUID}`)
  await expect(page.getByTestId('node-install-form-shell')).toBeVisible()
  await expect(page.getByText('SHA256:p/9PQX9v/SkQX0rvq29+94RHCVRrHfvVYE1DwDu/uhU')).toBeVisible()
  await expect(page.locator('.node-install-table--tasks tbody tr')).toHaveCount(3)
  await assertNoHorizontalOverflow(page, 'desktop default')

  // 表单与已保存凭证在桌面宽屏下并排显示
  const formBox = await page.getByTestId('node-install-form-shell').boundingBox()
  const credBox = await page.locator('.node-install-credential').boundingBox()
  expect(formBox).not.toBeNull()
  expect(credBox).not.toBeNull()
  expect(credBox!.x).toBeGreaterThan(formBox!.x + formBox!.width - 4)

  // 任务表格中的目标主机 IP 不应折行
  const targetCellHeight = await page.locator('.node-install-cell--target').first().evaluate(el => el.getBoundingClientRect().height)
  expect(targetCellHeight).toBeLessThan(48)

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'remote-install-desktop-password.png'), animations: 'disabled' })
  }

  // 切换认证方式到私钥：私钥输入区与口令框完整可见
  const privateKeyOption = page.locator('.node-install-form__auth-method label', { hasText: '私钥' })
  await privateKeyOption.click()
  await expect(privateKeyOption).toHaveClass(/node-install-segmented__item--active/)
  await expect(page.getByTestId('node-install-private-key-row')).toBeVisible()
  await expect(page.getByTestId('node-install-passphrase-field')).toBeVisible()
  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'remote-install-desktop-private-key.png'), animations: 'disabled' })
  }

  // 开启「使用已保存凭证」：收起 SSH 表单并显示已保存摘要条
  await page.locator('.node-install-form__saved-switch').click()
  await expect(page.getByTestId('node-install-ssh-fields')).toHaveCount(0)
  await expect(page.locator('.node-install-form__saved-banner')).toContainText('fsj@192.168.100.10:22')
  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'remote-install-desktop-saved.png'), animations: 'disabled' })
  }

  // 切回手动填写并直接提交空表单：校验拦截并将焦点移动到首个错误字段
  await page.locator('.node-install-form__saved-switch').click()
  await page.getByTestId('node-install-start').click()
  await expect(page.getByText('目标主机未填写')).toBeVisible()
  const focusedName = await page.evaluate(() => document.activeElement?.getAttribute('name'))
  expect(focusedName).toBe('ssh_host')

  expect(pageErrors).toEqual([])
})

test('移动端视口下远程安装页自适应堆叠且无横向溢出', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', err => pageErrors.push(err.message))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 390, height: 844 })
  await setupRichInstallPage(page)

  await page.goto(`/node_manager/node?panel=install&uuid=${INSTALL_NODE_UUID}`)
  await expect(page.getByTestId('node-install-form-shell')).toBeVisible()
  await expect(page.locator('.node-install-table--tasks tbody tr')).toHaveCount(3)
  await assertNoHorizontalOverflow(page, 'mobile remote install')

  // 移动端「测试连接」与「开始安装」按钮必须均在视口内完整可见（不被挤出裁剪）
  const probeBtnBox = await page.getByTestId('node-install-probe-btn').boundingBox()
  const startBtnBox = await page.getByTestId('node-install-start').boundingBox()
  expect(probeBtnBox).not.toBeNull()
  expect(startBtnBox).not.toBeNull()
  expect(probeBtnBox!.x).toBeGreaterThanOrEqual(0)
  expect(probeBtnBox!.x + probeBtnBox!.width).toBeLessThanOrEqual(390)
  expect(startBtnBox!.x).toBeGreaterThanOrEqual(0)
  expect(startBtnBox!.x + startBtnBox!.width).toBeLessThanOrEqual(390)

  // 切换到「手动部署」Tab 同样无横向溢出
  await page.getByTestId('node-install-mode-manual').click()
  await expect(page.getByTestId('node-install-manual-guide')).toBeVisible()
  await assertNoHorizontalOverflow(page, 'mobile remote install manual tab')
  await page.getByTestId('node-install-mode-ssh').click()

  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'remote-install-mobile.png'), fullPage: true, animations: 'disabled' })
  }

  expect(pageErrors).toEqual([])
})
