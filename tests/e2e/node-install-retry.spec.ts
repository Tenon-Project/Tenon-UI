import { expect, test, type Page } from '@playwright/test'

import {
  INSTALL_NODE_UUID,
  failedInstallTask,
  installOperatorPermissions,
  mockOfflineNode,
  type InstallApiState,
} from './support/nodeInstallStatus'
import { loginThroughUi } from './support/auth'

// 登录助手会做一次完整 SPA 冷启动（goto login → reload → 填表 → 跳转），
// 在本机同时跑 PG/目标容器/Django/worker/两个 vite 的重载环境下，
// 30s 默认超时偶发不够（共享助手 loginThroughUi 内的 reload 等 load 事件超时）。
// 仅放宽本测试的整体超时；后续断言仍为自动等待，不放松任何判定。
test.setTimeout(120000)

async function loginOperator(page: Page): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: 80,
      userName: 'install-retry-user',
      realName: 'Install Retry',
      email: 'install-retry@example.test',
      permissions: installOperatorPermissions,
    },
  })
}

test('重试弹窗渲染「自动提权到 root 安装」开关，并按原任务回填', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await loginOperator(page)
  // failedInstallTask() 的 auto_elevate_root 为 true，用于断言开关回填为选中
  const state: InstallApiState = { latestTask: failedInstallTask() }
  await mockOfflineNode(page, { permissions: installOperatorPermissions, state })

  // 等页面 load（含 bundle 加载）后再断言，保证安装表格已渲染；
  // 冷启动的 load 等待由上方 test.setTimeout(120000) 兜底
  await page.goto(`/node_manager/node?panel=install&uuid=${INSTALL_NODE_UUID}`)

  // 任务列表加载出失败任务；最新任务行有「进度」按钮
  const progressBtn = page.getByTestId('node-install-progress')
  await expect(progressBtn).toBeVisible()

  // 打开安装进度面板；任务详情载入后，失败任务展示「修改 SSH 凭证并重试」入口
  await progressBtn.click()
  const retryBar = page.locator('.install-progress__retry-bar')
  await expect(retryBar).toBeVisible()

  // 打开重试表单
  await retryBar.locator('button').click()
  const retryCard = page.locator('.install-progress__retry-card')
  await expect(retryCard).toBeVisible()

  // 核心：重试弹窗里有「自动提权到 root 安装」开关（此前主表单有、重试弹窗缺）
  const elevateSwitch = retryCard.locator('.v-switch', { hasText: '自动提权到 root 安装' })
  await expect(elevateSwitch).toBeVisible()

  // 开关按原任务 auto_elevate_root=true 回填为选中（Vuetify v-switch 渲染原生 <input type="checkbox">）
  const control = elevateSwitch.locator('input[type="checkbox"], [role="switch"]').first()
  await expect(control).toBeChecked()

  expect(pageErrors).toEqual([])
})
