import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: 'icon-font-live.spec.ts',
  timeout: 30_000,
  workers: 1,
  use: { baseURL: process.env.FRONTEND_E2E_BASE_URL || 'http://127.0.0.1:4190', locale: 'zh-CN' },
})
