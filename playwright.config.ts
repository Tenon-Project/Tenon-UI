import { defineConfig, devices } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

function pluginE2eProjects() {
  const repo = resolve(__dirname, '..')
  const roots = [join(repo, 'src/plugins'), join(repo, 'plugins')]
  const dirs: string[] = []
  const discover = (parent: string, depth: number) => {
    if (!existsSync(parent)) return
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const candidate = join(parent, entry.name)
      if (existsSync(join(candidate, 'plugin.yaml'))) {
        const testDir = join(candidate, 'tests/e2e')
        if (existsSync(testDir) && readdirSync(testDir).some(name => name.endsWith('.spec.ts'))) {
          dirs.push(testDir)
        }
        continue
      }
      if (depth > 0) discover(candidate, depth - 1)
    }
  }
  roots.forEach(root => discover(root, 1))
  return dirs.sort().map(testDir => ({
    name: `chromium:${basename(resolve(testDir, '../..'))}`,
    testDir,
    testMatch: '**/*.spec.ts',
    use: { ...devices['Desktop Chrome'] },
  }))
}

export default defineConfig({
  tsconfig: resolve(__dirname, 'tsconfig.playwright-plugin.json'),
  testMatch: [
    'tests/e2e/**/*.spec.ts',
    'tests/security/plugin-runtime.spec.ts',
    'tests/security/route-permission.spec.ts',
    'tests/security/token-storage.spec.ts',
    'tests/security/node-install-status.spec.ts',
  ],
  // Live acceptance specs use their own config and require the acceptance
  // runner's isolated stack and parameter bridge, not the fixture Vite server.
  testIgnore: ['tests/e2e/node-gateway-live.spec.ts', 'tests/e2e/acceptance/**/*.spec.ts'],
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
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: process.env.REAL_MCP_E2E === '1' ? undefined : {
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
    ...pluginE2eProjects(),
  ],
})
