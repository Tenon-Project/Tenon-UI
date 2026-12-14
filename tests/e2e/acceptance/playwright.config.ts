// 宿主域浏览器验收基线配置。
// 由 src/acceptance 运行器生成覆盖配置（baseURL/testDir/报告输出）后执行；
// 本文件不绑定任何环境地址——真实面板地址来自验收参数桥。
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: ['**/*.spec.ts'],
  timeout: 120_000,
  // 验收对象是共享的真实栈：串行执行避免多角色并发互踩。
  workers: 1,
  retries: 0,
  fullyParallel: false,
  expect: {
    timeout: 15_000,
  },
  use: {
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'on',
    video: 'retain-on-failure',
    actionTimeout: 20_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
