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
    if (
      (pathname.startsWith('/api/guard/') || pathname.startsWith('/api/llm/'))
      && await guardHandler(route, pathname, method)
    ) {
      return
    }
    await route.fulfill(apiData({}))
  })
}

const item = {
  id: 'r-1',
  kind_id: 'plugin:sample-plugin/power_control',
  kind_labels: { 'zh-CN': '示例设备控制', en: 'Sample device control' },
  requester_user_id: 11,
  scope_kind: 'plugin:sample-plugin/site',
  scope_id: 'site-1',
  risk: 3,
  revision: 1,
  payload_hash: 'a'.repeat(64),
  status: 'pending',
  current_stage: 0,
  summary: '关闭示例设备输出',
  created_at: '2026-12-05T08:00:00Z',
  updated_at: '2026-12-05T08:00:00Z',
  decided_at: null,
  stages: [
    {
      index: 0,
      status: 'active',
      quorum: 'n',
      required: 1,
      sources: ['permission:guard.review'],
      votes: [],
      assignments: [],
      candidates: [12],
    },
  ],
  payload: { action: 'off', device_id: 'dev-1' },
  policy_snapshot: {},
  result: {},
  comments: [],
  revisions: [],
}

const runtimeSettings = {
  preset: 'personal',
  receipt_ttl_seconds: 300,
  challenge_ttl_seconds: 600,
  offline_ticket_ttl_seconds: 900,
  cooldown_default_seconds: 5,
  personal_approval_force_mfa: false,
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
}

test('审批中心展示插件 kind 标签并打开详情', async ({ page }) => {
  await loginThroughUi(page, {
    user: { ...user, permissions: ['guard.center.access', 'guard.review'] },
    redirectTo: '/guard',
  })
  await installApiMocks(page, ['guard.center.access', 'guard.review'], async (route, pathname) => {
    if (pathname === '/api/guard/grants') {
      await route.fulfill(apiData({ items: [] }))
      return true
    }
    if (pathname === '/api/guard/confirmations') {
      await route.fulfill(apiData({ items: [], total: 0, page: 1, page_size: 20 }))
      return true
    }
    if (pathname === '/api/guard/requests') {
      await route.fulfill(apiData({ items: [item], total: 1, page: 1, page_size: 20 }))
      return true
    }
    if (pathname === '/api/guard/requests/r-1') {
      await route.fulfill(apiData(item))
      return true
    }
    return false
  })

  await page.goto('/guard')
  await expect(page.getByRole('heading', { name: '审批与确认' })).toBeVisible()
  await expect(page.getByText('关闭示例设备输出')).toBeVisible()
  await expect(page.getByText('示例设备控制').first()).toBeVisible()

  await page.getByRole('button', { name: '详细' }).click()
  const drawer = page.locator('.v-navigation-drawer')
  await expect(drawer.getByText('关闭示例设备输出')).toBeVisible()
  await expect(drawer.locator('[data-test="risk-meter"]')).toHaveAttribute('aria-label', '风险等级：高（3/4）')
  await expect(drawer.getByText('示例设备控制')).toBeVisible()
})

test('审批设置加载并保存运行期参数', async ({ page }) => {
  await loginThroughUi(page, {
    user: { ...user, permissions: ['guard.center.access', 'guard.policy.manage'] },
    redirectTo: '/guard/settings',
  })
  let saved: Record<string, unknown> | null = null
  await installApiMocks(
    page,
    ['guard.center.access', 'guard.policy.manage'],
    async (route, pathname, method) => {
      if (pathname === '/api/guard/policies') {
        await route.fulfill(apiData({ items: [], kinds: [] }))
        return true
      }
      if (pathname === '/api/groups/') {
        await route.fulfill(apiData({ list: [], maxPage: 0, total: 0 }))
        return true
      }
      if (pathname === '/api/guard/presets') {
        await route.fulfill(apiData({
          current: 'personal',
          items: [
            { id: 'personal', policies: {} },
            { id: 'standard', policies: {} },
          ],
        }))
        return true
      }
      if (pathname === '/api/guard/settings') {
        if (method === 'PUT') {
          saved = route.request().postDataJSON() as Record<string, unknown>
          await route.fulfill(apiData({ ...runtimeSettings, ...saved }))
        } else {
          await route.fulfill(apiData(runtimeSettings))
        }
        return true
      }
      return false
    },
  )

  await page.goto('/guard/settings')
  await expect(page.getByText('运行期参数')).toBeVisible()
  const toggle = page.locator('[data-test="personal-approval-force-mfa"]')
  const checkbox = toggle.getByRole("checkbox")
  await expect(toggle).toBeVisible()
  await expect(checkbox).not.toBeChecked()
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await toggle.scrollIntoViewIfNeeded()
    await expect(toggle).toBeVisible()
    const fields = await page.locator('.guard-settings__runtime-grid .v-text-field .v-field').evaluateAll(elements =>
      elements.map(element => {
        const box = element.getBoundingClientRect()
        return { height: box.height, bottom: box.bottom }
      }),
    )
    expect(fields).toHaveLength(5)
    expect(fields[0].height).toBeCloseTo(48, 0)
    for (const field of fields) expect(field.height).toBeCloseTo(fields[0].height, 0)
    const geometry = await toggle.evaluate(el => {
      const b = el.getBoundingClientRect()
      const label = el.querySelector(".v-label")?.getBoundingClientRect()
      const hint = el.querySelector(".v-messages")?.getBoundingClientRect()
      return { left: b.left, right: b.right, top: b.top, viewport: innerWidth, label: label && { left: label.left, right: label.right }, hint: hint && { left: hint.left, right: hint.right } }
    })
    console.log(JSON.stringify({ width, geometry, fields }))
    expect(geometry.top).toBeGreaterThan(Math.max(...fields.map(field => field.bottom)))
    expect(geometry.left).toBeGreaterThanOrEqual(0)
    expect(geometry.right).toBeLessThanOrEqual(width + 1)
    expect(geometry.label?.right ?? width+10).toBeLessThanOrEqual(width+1)
    expect(geometry.hint?.right ?? width+10).toBeLessThanOrEqual(width+1)
    const risk = page.locator('.guard-settings__risk-grid')
    await risk.scrollIntoViewIfNeeded()
    const riskGeometry = await risk.evaluate(container => {
      const select = container.querySelector('.v-select .v-field')!
      const switches = [...container.querySelectorAll('.v-switch')].map(el =>
        ({ thumb: el.querySelector('.v-switch__thumb')!, label: el.querySelector('.v-label')! })),
      rect = (el: Element) => {
        const b = el.getBoundingClientRect()
        return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, centerY: (b.top + b.bottom) / 2, height: b.height }
      }
      return { select: rect(select), switches: switches.map(x => ({ thumb: rect(x.thumb), label: rect(x.label) })) }
    })
    console.log(JSON.stringify({ width, riskGeometry }))
    expect(riskGeometry.switches).toHaveLength(2)
    if (width > 320) {
      for (const { thumb, label } of riskGeometry.switches) {
        expect(Math.abs(thumb.centerY - riskGeometry.select.centerY)).toBeLessThanOrEqual(1)
        expect(Math.abs(label.centerY - riskGeometry.select.centerY)).toBeLessThanOrEqual(1)
      }
    } else {
      for (const { thumb, label } of riskGeometry.switches) {
        expect(thumb.left).toBeGreaterThanOrEqual(0)
        expect(label.right).toBeLessThanOrEqual(width + 1)
      }
      expect(riskGeometry.switches[0].thumb.top).toBeGreaterThan(riskGeometry.select.bottom)
      expect(riskGeometry.switches[1].thumb.top).toBeGreaterThan(riskGeometry.switches[0].label.bottom)
    }
    await page.screenshot({ path: test.info().outputPath(`personal-approval-risk-alignment-${width}.png`) })
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await checkbox.check()
  await expect(checkbox).toBeChecked()
  const receiptTtl = page.getByLabel('回执有效期（秒）')
  await expect(receiptTtl).toHaveValue('300')
  await receiptTtl.fill('600')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const dialog = page.locator('.v-dialog')
  await expect(dialog.getByText('保存运行期设置')).toBeVisible()
  await dialog.getByLabel('二次验证码').fill('123456')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect.poll(() => saved?.receipt_ttl_seconds).toBe(600)
  expect(saved?.step_up_code).toBe('123456')
  expect(saved?.personal_approval_force_mfa).toBe(true)
})

test('AI 语义评估的供应商与模型使用联动下拉并随保存提交', async ({ page }) => {
  await loginThroughUi(page, {
    user: { ...user, permissions: ['guard.center.access', 'guard.policy.manage'] },
    redirectTo: '/guard/settings',
  })
  let saved: Record<string, unknown> | null = null
  const modelRequests: string[] = []
  await installApiMocks(
    page,
    ['guard.center.access', 'guard.policy.manage'],
    async (route, pathname, method) => {
      if (pathname === '/api/guard/policies') {
        await route.fulfill(apiData({ items: [], kinds: [] }))
        return true
      }
      if (pathname === '/api/groups/') {
        await route.fulfill(apiData({ list: [], maxPage: 0, total: 0 }))
        return true
      }
      if (pathname === '/api/guard/presets') {
        await route.fulfill(apiData({
          current: 'personal',
          items: [{ id: 'personal', policies: {} }, { id: 'standard', policies: {} }],
        }))
        return true
      }
      if (pathname === '/api/llm/providers') {
        await route.fulfill(apiData({
          ok: true,
          options: [
            { title: 'llama-swap', value: 'llama-swap', enabled: true, model_count: 1 },
            { title: 'DeepSeek', value: 'deepseek', enabled: true, model_count: 1 },
          ],
        }))
        return true
      }
      if (pathname === '/api/llm/providers/models') {
        const providerKey = new URL(route.request().url()).searchParams.get('provider_key') || ''
        modelRequests.push(providerKey)
        await route.fulfill(apiData({
          ok: true,
          options: providerKey === 'deepseek'
            ? [{ title: 'DeepSeek Chat', value: 'deepseek-chat', context_window: 64000 }]
            : [{ title: 'DeepSeek Flash', value: 'deepseek-flash', context_window: 128000 }],
        }))
        return true
      }
      if (pathname === '/api/guard/settings') {
        if (method === 'PUT') {
          saved = route.request().postDataJSON() as Record<string, unknown>
          await route.fulfill(apiData({ ...runtimeSettings, ...saved }))
        } else {
          await route.fulfill(apiData({
            ...runtimeSettings,
            shell_ai_enabled: true,
            shell_ai_connector: 'llama-swap',
            shell_ai_model: 'deepseek-flash',
          }))
        }
        return true
      }
      return false
    },
  )

  await page.goto('/guard/settings')
  const providerSelect = page.locator('[data-test="ai-provider-select"]')
  const modelSelect = page.locator('[data-test="ai-model-select"]')
  await expect(providerSelect).toBeVisible()
  await expect(modelSelect).toBeVisible()
  await expect.poll(() => modelRequests).toContain('llama-swap')

  await providerSelect.locator('.v-field').click()
  await page.locator('.v-overlay--active .v-list-item').filter({ hasText: 'DeepSeek' }).first().click()
  await expect.poll(() => modelRequests.at(-1)).toBe('deepseek')

  await modelSelect.locator('.v-field').click()
  await page.locator('.v-overlay--active .v-list-item').filter({ hasText: 'DeepSeek Chat' }).first().click()
  await expect(modelSelect.locator('.v-field')).toContainText('DeepSeek Chat')

  await page.getByRole('button', { name: '保存', exact: true }).click()
  const dialog = page.locator('.v-dialog')
  await expect(dialog.getByText('保存运行期设置')).toBeVisible()
  await dialog.getByLabel('二次验证码').fill('123456')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect.poll(() => saved?.shell_ai_connector).toBe('deepseek')
  expect(saved?.shell_ai_model).toBe('deepseek-chat')
})

test('审批中心支持转交与结构化修订', async ({ page }) => {
  const actionableItem = {
    ...item,
    stages: [
      {
        ...item.stages[0],
        candidates: [user.id],
      },
    ],
  }
  let transferred: Record<string, unknown> | null = null
  let revised: Record<string, unknown> | null = null
  await loginThroughUi(page, {
    user: { ...user, permissions: ['guard.center.access', 'guard.review'] },
    redirectTo: '/guard',
  })
  await installApiMocks(page, ['guard.center.access', 'guard.review'], async (route, pathname, method) => {
    if (pathname === '/api/guard/requests' && method === 'GET') {
      await route.fulfill(apiData({ items: [actionableItem], total: 1, page: 1, page_size: 20 }))
      return true
    }
    if (pathname === '/api/guard/requests/r-1' && method === 'GET') {
      await route.fulfill(apiData(actionableItem))
      return true
    }
    if (pathname === '/api/guard/requests/r-1/transfer' && method === 'POST') {
      transferred = route.request().postDataJSON() as Record<string, unknown>
      await route.fulfill(apiData({ status: 'ok' }))
      return true
    }
    if (pathname === '/api/guard/requests/r-1/revise' && method === 'POST') {
      revised = route.request().postDataJSON() as Record<string, unknown>
      await route.fulfill(apiData({ status: 'ok' }))
      return true
    }
    if (pathname === '/api/guard/grants' || pathname === '/api/guard/confirmations') {
      await route.fulfill(apiData({ items: [] }))
      return true
    }
    return false
  })
  await page.route(/\/api\/users\/\?/, async route => {
    await route.fulfill(apiData({
      maxPage: 1,
      currentPage: 1,
      list: [{ id: 12, userName: 'reviewer', realName: 'Guard Reviewer', email: 'r@example.test' }],
    }))
  })

  await page.goto('/guard')
  await expect(page.getByText('关闭示例设备输出')).toBeVisible()
  const row = page.locator('tbody tr').first()
  await row.getByRole('button').last().click()
  await page.getByText('转交', { exact: true }).click()
  const transferDialog = page.getByRole('dialog').filter({ hasText: '转交' })
  await expect(transferDialog).toBeVisible()
  await transferDialog.getByRole('combobox', { name: '选择用户' }).click()
  await page.getByText('Guard Reviewer', { exact: true }).click()
  await transferDialog.getByLabel('处理备注').fill('请复核')
  await transferDialog.getByRole('button', { name: '确定' }).click()
  await expect.poll(() => transferred?.to_user_id).toBe(12)
  expect(transferred?.note).toBe('请复核')

  await row.getByRole('button').last().click()
  await page.getByText('修订', { exact: true }).click()
  const reviseDialog = page.getByRole('dialog').filter({ hasText: '修订' })
  await expect(reviseDialog).toBeVisible()
  await expect(reviseDialog.getByText('action', { exact: true })).toBeVisible()
  await expect(reviseDialog.getByText('device_id', { exact: true })).toBeVisible()
  const valueInputs = reviseDialog.getByRole('textbox')
  await expect(valueInputs.first()).toHaveValue('off')
  await valueInputs.first().fill('on')
  await reviseDialog.getByRole('button', { name: '确定' }).click()
  await expect.poll(() => (revised?.payload as Record<string, unknown> | undefined)?.action).toBe('on')
})
