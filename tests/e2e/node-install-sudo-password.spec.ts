import { expect, test, type Page } from '@playwright/test'

import {
  INSTALL_NODE_NAME,
  INSTALL_NODE_UUID,
  installOperatorPermissions,
  mockOfflineNode,
  waitingSudoInstallTask,
} from './support/nodeInstallStatus'
import type { InstallApiState } from './support/nodeInstallStatus'
import { loginThroughUi } from './support/auth'

const SUDO_VALUE = 'Correct-Horse-9'

async function seedUser(page: Page): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: 62,
      userName: 'sudo-operator',
      realName: 'Sudo Operator',
      email: 'sudo-operator@example.test',
      permissions: installOperatorPermissions,
    },
  })
}

test('安装等待 sudo 密码：状态页展示接管提示，输入密码后经真实接口提交', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await seedUser(page)
  const state: InstallApiState = { latestTask: waitingSudoInstallTask() }
  const { calls } = await mockOfflineNode(page, { permissions: installOperatorPermissions, state })

  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)
  await expect(page.getByRole('heading', { name: INSTALL_NODE_NAME })).toBeVisible()

  // 状态页安装卡片出现，状态标签为「等待 sudo 密码」。
  const installCard = page.getByTestId('overview-install-card')
  await expect(installCard).toBeVisible()
  await expect(page.getByTestId('overview-install-status')).toContainText('等待 sudo 密码')

  // 接管提示卡片渲染：标题、密码输入框都在，等待态仍是运行中（取消入口仍在）。
  const sudoPrompt = page.getByTestId('install-sudo-prompt')
  await expect(sudoPrompt).toBeVisible()
  await expect(sudoPrompt).toContainText('需要 sudo 密码')
  const sudoField = page.getByTestId('install-sudo-password')
  await expect(sudoField).toBeVisible()
  const sudoInput = sudoField.locator('input')
  await expect(sudoInput).toHaveAttribute('type', 'password')
  await expect(installCard.getByLabel('取消任务', { exact: true })).toBeVisible()

  // 空密码时「继续安装」禁用（前端守卫），不触发任何提交。
  const continueBtn = sudoPrompt.getByRole('button', { name: '继续安装' })
  await expect(continueBtn).toBeDisabled()
  expect(calls.sudoPayloads).toHaveLength(0)

  // 填入 sudo 密码后提交：走真实接口路径，密码只出现在请求体；提交成功清空输入并给出反馈。
  await sudoInput.fill(SUDO_VALUE)
  await expect(continueBtn).toBeEnabled()
  await continueBtn.click()
  await expect.poll(() => calls.sudoPayloads).toHaveLength(1)
  expect(calls.sudoPayloads[0]).toEqual({ password: SUDO_VALUE, code: '' })
  await expect(sudoInput).toHaveValue('')
  await expect(page.getByText('sudo 密码已提交，安装将继续')).toBeVisible()

  expect(pageErrors).toEqual([])
})

test('手机视口下 sudo 密码接管卡片完整可见且不超出视口', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedUser(page)
  const state: InstallApiState = { latestTask: waitingSudoInstallTask() }
  await mockOfflineNode(page, { permissions: installOperatorPermissions, state })

  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}`)

  const sudoPrompt = page.getByTestId('install-sudo-prompt')
  await expect(sudoPrompt).toBeVisible()
  await expect(page.getByTestId('install-sudo-password')).toBeVisible()
  await expect(sudoPrompt.getByRole('button', { name: '继续安装' })).toBeVisible()

  // 接管卡片本身不能超出视口宽度（不横向溢出）。
  const box = await sudoPrompt.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x, 'card left edge should be within viewport').toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width, 'card right edge should be within viewport').toBeLessThanOrEqual(390)
})
