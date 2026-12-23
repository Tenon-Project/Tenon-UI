import { expect, test, type Page, type Route } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

const user = {
  id: 9,
  userName: 'guard-admin',
  realName: 'Guard Admin',
  email: 'guard@example.test',
  enable2FA: false,
  isNewUser: false,
  roleId: null,
  roleIds: [],
  roleName: null,
}

type GuardHandler = (route: Route, pathname: string, method: string) => Promise<boolean>

async function installApiMocks(
  page: Page,
  permissions: string[],
  guardHandler: GuardHandler,
): Promise<void> {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route(/^https?:\/\/[^/]+\/api\//, async route => {
    const request = route.request()
    const pathname = new URL(request.url()).pathname
    const method = request.method()
    if (pathname === '/api/auth/status') {
      await route.fulfill(apiData({ authenticated: true, user_id: user.id }))
      return
    }
    if (pathname === '/api/users/me') {
      await route.fulfill(apiData({ ...user, permissions }))
      return
    }
    if (pathname === '/api/settings/server-config') {
      await route.fulfill(apiData({
        init: true,
        installed: true,
        webSite_name: 'Tenon',
        forceTwoFactorBind: false,
        email_configured: true,
      }))
      return
    }
    if (pathname === '/api/guard/center-meta') {
      await route.fulfill(apiData({ preset: 'standard' }))
      return
    }
    if (pathname === '/api/install/status') {
      await route.fulfill(apiData({ installed: true }))
      return
    }
    if (pathname.startsWith('/api/guard/') && await guardHandler(route, pathname, method)) {
      return
    }
    await route.fulfill(apiData({}))
  })
}

const v2RequestItem = {
  id: 'req-v2-1',
  kind_id: 'cluster.playbook.run',
  requester_user_id: 11,
  scope_kind: 'group',
  scope_id: '10',
  risk: 3,
  revision: 2,
  payload_hash: 'b'.repeat(64),
  status: 'pending',
  current_stage: 0,
  summary: '运行滚动升级 Playbook',
  created_at: '2026-12-13T08:00:00Z',
  updated_at: '2026-12-13T08:00:00Z',
  decided_at: null,
  stages: [
    {
      index: 0,
      status: 'active',
      quorum: 'n',
      required: 1,
      sources: [{ kind: 'permission', value: 'guard.review' }],
      votes: [
        {
          user_id: 12,
          user_name: '张运维',
          decision: 'approve',
          note: '变更窗口已确认',
          created_at: '2026-12-13T08:05:00Z',
        },
      ],
      assignments: [],
      candidates: [9, 12],
    },
  ],
  preview: {
    version: 2,
    headline: {
      action: 'run',
      object_kind: 'playbook',
      count: 3,
      object_label: 'rolling-upgrade',
    },
    blocks: [
      {
        type: 'targets',
        kind: 'node',
        total: 3,
        items: [
          { id: 'n-1', label: 'prod-web-01', status: 'online' },
          { id: 'n-2', label: 'prod-web-02', status: 'offline' },
          { id: 'n-3', label: 'prod-web-03', status: 'online' },
        ],
      },
      {
        type: 'code',
        language: 'bash',
        code: 'ansible-playbook rolling.yml --limit prod-web',
        danger_spans: [{ start: 0, end: 16, reason: '集群编排执行' }],
      },
      {
        type: 'impact',
        reversible: false,
        factors: [{ label_key: 'guard.kindLabels.cluster.playbook.run', risk: 3, detail: '会依次重启 Web 服务' }],
      },
    ],
  },
  payload: { playbook: 'rolling-upgrade', group_id: 10 },
  policy_snapshot: {},
  result: {},
  comments: [],
  revisions: [],
}

test('审批中心详情抽屉展示 v2 blocks 与阶段时间线', async ({ page }) => {
  const perms = ['guard.center.access', 'guard.review', 'guard.policy.manage']
  await loginThroughUi(page, {
    user: { ...user, permissions: perms },
    redirectTo: '/guard',
  })
  await installApiMocks(page, perms, async (route, pathname) => {
    if (pathname === '/api/guard/grants') {
      await route.fulfill(apiData({ items: [] }))
      return true
    }
    if (pathname === '/api/guard/confirmations') {
      await route.fulfill(apiData({ items: [], total: 0, page: 1, page_size: 20 }))
      return true
    }
    if (pathname === '/api/guard/requests') {
      await route.fulfill(apiData({ items: [v2RequestItem], total: 1, page: 1, page_size: 20 }))
      return true
    }
    if (pathname === '/api/guard/requests/req-v2-1') {
      await route.fulfill(apiData(v2RequestItem))
      return true
    }
    if (pathname === '/api/guard/policies') {
      await route.fulfill(apiData({ items: [], kinds: [] }))
      return true
    }
    if (pathname === '/api/guard/presets') {
      await route.fulfill(apiData({ current: 'standard', items: [{ id: 'standard', policies: {} }] }))
      return true
    }
    if (pathname === '/api/guard/settings') {
      await route.fulfill(apiData({
        preset: 'standard',
        receipt_ttl_seconds: 300,
        challenge_ttl_seconds: 600,
        offline_ticket_ttl_seconds: 900,
        cooldown_default_seconds: 5,
        agent_risk_bump: true,
        grant_suggest_threshold: 3,
        nudge_interval_minutes: 60,
        daily_digest_time: '09:00',
        approval_backend: 'builtin',
        approval_backend_by_kind: {},
        shell_danger_command_mode: 'warn',
        shell_ai_enabled: false,
        shell_ai_connector: '',
        shell_ai_model: '',
        shell_ai_threshold: 0.65,
        shell_ai_timeout_s: 8,
      }))
      return true
    }
    return false
  })

  await page.goto('/guard')
  await expect(page.getByText('运行滚动升级 Playbook')).toBeVisible()
  await page.getByRole('button', { name: '详细' }).click()

  const drawer = page.locator('.v-navigation-drawer')
  await expect(drawer.getByText('审批详情')).toBeVisible()
  await expect(drawer.locator('[data-test="guard-approval-detail"]')).toBeVisible()
  await expect(drawer.locator('[data-test="approval-status-chip"]')).toHaveCount(0)
  await expect(drawer.locator('[data-test="guard-progress-status"]')).toContainText('待审批')
  await expect(drawer.locator('[data-test="guard-card-shell"]')).toHaveClass(/gc-shell--borderless/)
  await expect(drawer.locator('[data-test="guard-title"]')).toContainText('运行 Playbook「rolling-upgrade」（3 台节点）')
  await expect(drawer.locator('[data-test="guard-scale-summary"]')).toHaveCount(0)
  await expect(drawer.locator('[data-test="targets-total"]')).toContainText('共 3 个目标 · 1 离线')
  await expect(drawer.locator('[data-test="block-targets"]')).toContainText('prod-web-02')
  await expect(drawer.locator('[data-test="block-code"]')).toContainText('ansible-playbook rolling.yml')
  await expect(drawer.locator('[data-test="block-impact"]')).toContainText('不可撤销操作')
  await expect(drawer.locator('[data-test="approval-stages-timeline"]')).toContainText('张运维')
})

test('离线确认页分步向导支持短语复制与提交完成', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  let confirmedPayload: Record<string, unknown> | null = null

  await loginThroughUi(page, {
    user: { ...user, permissions: ['guard.center.access'] },
    redirectTo: '/guard',
  })
  await installApiMocks(page, ['guard.center.access'], async (route, pathname, method) => {
    if (pathname === '/api/guard/act/ticket-e2e-1' && method === 'GET') {
      await route.fulfill(apiData({
        id: 'act-e2e-1',
        kind_id: 'cluster.file.deploy',
        summary: '分发配置文件包',
        risk: 2,
        strength: 'type_phrase',
        step_up_required: false,
        confirmation_phrase: 'DEPLOY-CONF',
        payload_hash: 'c'.repeat(64),
        preview: {
          version: 2,
          headline: {
            action: 'deploy',
            object_kind: 'bundle',
            count: 2,
            object_label: 'nginx-bundle',
          },
          blocks: [
            {
              type: 'files',
              items: [{ name: 'nginx.conf', size: 1024, dest_path: '/etc/nginx/nginx.conf', overwrite: true }],
            },
            {
              type: 'targets',
              kind: 'node',
              total: 2,
              items: [
                { id: 'n1', label: 'edge-01', status: 'online' },
                { id: 'n2', label: 'edge-02', status: 'online' },
              ],
            },
            {
              type: 'impact',
              reversible: false,
              factors: [{ label_key: 'guard.kindLabels.cluster.file.deploy', risk: 2 }],
            },
          ],
        },
      }))
      return true
    }
    if (pathname === '/api/guard/act/ticket-e2e-1' && method === 'POST') {
      confirmedPayload = route.request().postDataJSON() as Record<string, unknown>
      await route.fulfill(apiData({
        guard_id: 'act-e2e-1',
        kind_id: 'cluster.file.deploy',
        payload_hash: 'c'.repeat(64),
        revision: 1,
        actor_user_id: user.id,
        issued_at: '2026-12-13T09:00:00Z',
        expires_at: null,
        token: 'receipt-e2e-1',
      }))
      return true
    }
    return false
  })

  await page.goto('/guard/act/ticket-e2e-1')
  await expect(page.locator('[data-test="guard-title"]')).toContainText('分发文件包「nginx-bundle」（2 个文件）')
  await expect(page.locator('[data-test="wizard-step"]')).toHaveCount(3)
  await expect(page.locator('[data-test="block-files"]')).toContainText('nginx.conf')

  await page.locator('[data-test="wizard-next-btn"]').click()
  await expect(page.locator('[data-test="block-impact"]')).toBeVisible()

  await page.locator('[data-test="wizard-next-btn"]').click()
  await expect(page.locator('[data-test="confirm-phrase-value"]')).toHaveText('DEPLOY-CONF')

  await page.locator('[data-test="copy-confirm-phrase"]').click()
  await expect(page.locator('[data-test="copy-confirm-phrase"]')).toContainText('已复制')

  await page.locator('[data-test="confirm-phrase-input"] input').fill('DEPLOY-CONF')
  await page.locator('[data-test="guard-confirm-btn"]').click()

  await expect.poll(() => confirmedPayload?.phrase).toBe('DEPLOY-CONF')
  await expect(page.locator('[data-test="offline-done"]')).toBeVisible()
})

test('顶部审批铃铛点击条目跳转 ?request= 并自动打开详情，且适配暗色模式', async ({ page }) => {
  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  const perms = ['guard.center.access', 'guard.review', 'guard.policy.manage']
  await loginThroughUi(page, {
    user: { ...user, permissions: perms },
    redirectTo: '/guard',
  })
  await installApiMocks(page, perms, async (route, pathname) => {
    if (pathname === '/api/guard/grants') {
      await route.fulfill(apiData({ items: [] }))
      return true
    }
    if (pathname === '/api/guard/confirmations') {
      await route.fulfill(apiData({ items: [], total: 0, page: 1, page_size: 20 }))
      return true
    }
    if (pathname === '/api/guard/requests') {
      await route.fulfill(apiData({ items: [v2RequestItem], total: 1, page: 1, page_size: 20 }))
      return true
    }
    if (pathname === '/api/guard/requests/req-v2-1') {
      await route.fulfill(apiData(v2RequestItem))
      return true
    }
    if (pathname === '/api/guard/policies') {
      await route.fulfill(apiData({ items: [], kinds: [] }))
      return true
    }
    if (pathname === '/api/guard/presets') {
      await route.fulfill(apiData({ current: 'standard', items: [{ id: 'standard', policies: {} }] }))
      return true
    }
    if (pathname === '/api/guard/settings') {
      await route.fulfill(apiData({
        preset: 'standard',
        receipt_ttl_seconds: 300,
        challenge_ttl_seconds: 600,
        offline_ticket_ttl_seconds: 900,
        cooldown_default_seconds: 5,
        agent_risk_bump: true,
        grant_suggest_threshold: 3,
        nudge_interval_minutes: 60,
        daily_digest_time: '09:00',
        approval_backend: 'builtin',
        approval_backend_by_kind: {},
        shell_danger_command_mode: 'warn',
        shell_ai_enabled: false,
        shell_ai_connector: '',
        shell_ai_model: '',
        shell_ai_threshold: 0.65,
        shell_ai_timeout_s: 8,
      }))
      return true
    }
    return false
  })

  // 切换到暗色模式并验证渲染
  await page.evaluate(() => {
    window.localStorage.setItem('tenon-theme', 'dark')
  })
  await page.goto('/guard/settings')
  await page.evaluate(() => {
    window.localStorage.setItem('tenon-theme', 'dark')
  })
  await page.reload()
  await expect(page.locator('.v-application')).toBeVisible()

  await page.locator('[data-test="user-info-menu-button"]').click()
  await page.locator('[data-test="guard-inbox-bell"]').click()
  const compactRow = page.locator('[data-test="guard-compact-row"]').first()
  await expect(compactRow).toBeVisible()
  await compactRow.click()

  await expect(page).toHaveURL(/\/guard\?request=req-v2-1/)
  const drawer = page.locator('.v-navigation-drawer')
  await expect(drawer.locator('[data-test="guard-approval-detail"]')).toBeVisible()
  await expect(drawer.locator('[data-test="guard-card-shell"]')).toBeVisible()

  const themeClass = await page.locator('.v-application').getAttribute('class')
  expect(themeClass || '').toContain('v-theme--dark')
  expect(consoleErrors).toEqual([])
})
