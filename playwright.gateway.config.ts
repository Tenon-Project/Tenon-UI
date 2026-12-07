import { defineConfig, devices } from '@playwright/test'

const requiredEnvironment = [
  'TENON_GATEWAY_E2E_PANEL_URL',
  'TENON_GATEWAY_E2E_USERNAME',
  'TENON_GATEWAY_E2E_PASSWORD',
  'TENON_GATEWAY_E2E_NODE_UUID',
]
const missingEnvironment = requiredEnvironment.filter(name => !process.env[name])

if (missingEnvironment.length > 0) {
  throw new Error(`Missing live gateway E2E settings: ${missingEnvironment.join(', ')}`)
}

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'node-gateway-live.spec.ts',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 1,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.TENON_GATEWAY_E2E_PANEL_URL,
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
})
