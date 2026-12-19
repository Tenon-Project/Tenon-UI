import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testMatch: [
    'tests/e2e/**/*.spec.ts',
    'tests/security/plugin-runtime.spec.ts',
    'tests/security/route-permission.spec.ts',
    'tests/security/token-storage.spec.ts',
    'tests/security/node-install-status.spec.ts',
  ],
  testIgnore: ['tests/e2e/node-gateway-live.spec.ts'],
  timeout: 30_000,
  // 用例共享同一个首次编译中的 Vite 服务；并行启动会让低配/繁忙环境随机
  // 停留在应用加载壳，串行执行保证真实页面断言可复现。
  workers: 1,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
