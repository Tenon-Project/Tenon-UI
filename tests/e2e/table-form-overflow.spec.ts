import { expect, test, type Page } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

/**
 * 全站表格与表单显示效果及极端数据溢出真实浏览器 E2E 回归。
 *
 * 在真实 Chromium 浏览器中分别以桌面端（1440x960）和移动端（390x844）、
 * 浅色与深色主题渲染代表性表格和表单页面，注入极端无空格长字符串、
 * 超长 JSON payload、超长报错信息、超长邮箱/主机名/标签，逐项测量：
 * 1. 页面视口不得发生横向溢出（scrollWidth === clientWidth）；
 * 2. 表格表头不折行，表格卡片不越界，宽表在 `.v-table__wrapper` 内部安全横向滚动；
 * 3. `table-layout: fixed` 表格相邻列内容互不重叠；
 * 4. 表单弹窗不超出移动端视口，输入框遵循 outlined 视觉基线且校验错误可见不越界。
 */

const LONG_UNBROKEN = 'superlongunbrokentoken_0123456789abcdef_https://very-long-internal-endpoint.example.invalid/api/v1/clusters/prod-east-01/deployments/sha256-9f86d081884c7d659a2feaa0c55ad015'
const LONG_EMAIL = 'extremely.long.service.account.username.for.overflow.check@sub.internal.cluster.example.com'
const LONG_HOSTNAME = 'gpu-h100-prod-cn-east-rack42-slot08-extremely-long-hostname.internal.example.com'
const LONG_PAYLOAD = {
  target: LONG_UNBROKEN,
  command: 'rsync -avz --delete /var/lib/tenon/artifacts/2026-11-26/release-v9.9.9-rc1/ /opt/production/current/',
  retries: 5,
}

const ADMIN_PERMISSIONS = [
  '*',
  'node.view',
  'node.view_all',
  'node.telemetry.read',
  'node.process.read',
  'node.edit',
  'user.manage',
  'permission.manage',
  'audit.read',
  'plugin.manage',
  'cluster.group.read',
  'cluster.group.edit',
  'playbook.read',
  'playbook.run',
  'playbook.edit',
]

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 960 },
  { name: 'mobile', width: 390, height: 844 },
] as const

async function loginAsAdmin(page: Page): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: 1,
      userName: 'overflow-admin',
      realName: 'Overflow Admin',
      email: 'overflow-admin@example.test',
      permissions: ADMIN_PERMISSIONS,
    },
  })
}

async function mockOverflowApis(page: Page): Promise<void> {
  await page.route('**/api/users/**', route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname === '/api/users/me') return route.fallback()
    if (pathname.startsWith('/api/users/password-reset-requests')) {
      return route.fulfill(apiData({ list: [], currentPage: 1, maxPage: 1 }))
    }
    return route.fulfill(apiData({
      list: [
        {
          id: 101,
          userName: 'extremely_long_username_without_spaces_001',
          realName: '超长无空格中文真实姓名用于验证表格单元格不会撑爆整行布局',
          email: LONG_EMAIL,
          roleId: 1,
          roleName: '超级平台基础设施运维与安全审计管理员角色组',
          disable: false,
          maxLoginDevices: 10,
          enable2FA: true,
          twoFactorMethodNames: ['TOTP 认证器应用', '硬件安全密钥 WebAuthn FIDO2'],
          createdAt: '2026-11-26T10:00:00Z',
          lastLoginTime: '2026-11-26T15:30:00Z',
          lastLoginIP: '2001:db8:85a3:0:0:8a2e:370:7334',
        },
      ],
      currentPage: 1,
      maxPage: 1,
    }))
  })

  await page.route('**/api/permissions/roles**', route => route.fulfill(apiData({
    list: [
      { id: 1, name: '超级平台基础设施运维与安全审计管理员角色组', description: LONG_UNBROKEN },
    ],
    currentPage: 1,
    maxPage: 1,
  })))

  await page.route('**/api/scheduler/overview/**', route => route.fulfill(apiData({
    runner_active: true,
    total: 1,
    running: 1,
    plugin_count: 1,
    jobs: [
      {
        job_id: `plugin.site_watch.extremely_long_scheduler_job_identifier_${'x'.repeat(60)}`,
        owner: 'site_watch_plugin_owner_long_name',
        source: 'plugin',
        kind: 'cron',
        schedule: '*/5 * * * * (Asia/Shanghai)',
        description: `超长定时任务说明文本用于测试多行截断与防溢出：${LONG_UNBROKEN}`,
        payload: LONG_PAYLOAD,
        running: true,
      },
    ],
  })))

  await page.route('**/api/workers/stats/**', route => route.fulfill(apiData({
    handler_count: 2,
    queues: [
      { name: 'default', pending: 3 },
      { name: 'plugin.long_queue_name_for_overflow_testing', pending: 1 },
    ],
    handlers: [
      'src.apps.workers.handlers.very_long_handler_name_for_overflow_check',
      'src.apps.workers.handlers.plugin_manifest_sync_handler',
    ],
    dlq: { count: 1 },
    runtime: {
      mode: 'embedded',
      embedded_queues: ['default', 'maintenance', 'telemetry'],
      embedded_max_concurrent: 4,
      embedded_poll_timeout: 5,
      embedded_poll_interval: 1,
    },
    retry_policies: {
      default: { max_attempts: 3, base_delay_ms: 1000, max_delay_ms: 30000, backoff_factor: 2, jitter: true },
    },
    degradation: {
      policy: { queue_full_threshold: 1000, dependency_check_interval: 30 },
      circuit_breakers: [],
    },
  })))

  await page.route('**/api/workers/dlq/**', route => route.fulfill(apiData({
    count: 1,
    currentPage: 1,
    maxPage: 1,
    list: [
      {
        task_id: `task_${'deadbeef'.repeat(10)}`,
        task_type: 'plugin.deployment.execute_long_running_pipeline_task',
        queue: 'default',
        status: 'dead',
        attempts: 3,
        failed_at: '2026-11-26T15:00:00Z',
        error: `RuntimeError: ConnectionRefusedError while syncing ${LONG_UNBROKEN}`,
        payload: LONG_PAYLOAD,
      },
    ],
  })))

  await page.route('**/api/nodes/?**', route => route.fulfill(apiData({
    list: [
      {
        uuid: 'overflow-node-01',
        name: `gpu-prod-cn-east-overflow-node-${'n'.repeat(50)}`,
        description: LONG_UNBROKEN,
        tags: ['production-extremely-long-tag-name-001', 'gpu:nvidia-h100-80gb-sxm5', 'third-tag'],
        group: '超长无空格生产集群分组名称用于验证表格列宽截断',
        creator: 'overflow-admin',
        enable_auth_restrictions: true,
        warning_count: 12,
        baseData: {
          online: true,
          platform: 'Linux-6.8.0-45-generic-x86_64-with-glibc2.39-Ubuntu-24.04-LTS',
          hostname: LONG_HOSTNAME,
          cpu_usage: '88.5%',
          memory_used: '76.2%',
          storage_used: '64.0%',
          gpu_count: 8,
          gpu_usage: 91,
        },
      },
    ],
    currentPage: 1,
    maxPage: 1,
  })))
}

async function assertNoViewportOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }))
  expect(metrics.scrollWidth, `${label}: documentElement 发生横向溢出`).toBeLessThanOrEqual(metrics.clientWidth + 1)
  expect(metrics.bodyScrollWidth, `${label}: body 发生横向溢出`).toBeLessThanOrEqual(metrics.clientWidth + 1)
}

async function assertDialogWithinViewport(page: Page, label: string): Promise<void> {
  const result = await page.evaluate(() => {
    const content = document.querySelector('.v-dialog.v-overlay--active .v-overlay__content')
    if (!content) return null
    const rect = content.getBoundingClientRect()
    return {
      left: rect.left,
      right: rect.right,
      width: rect.width,
      viewportWidth: window.innerWidth,
      scrollWidth: content.scrollWidth,
      clientWidth: content.clientWidth,
    }
  })
  expect(result, `${label}: 应存在可见弹窗`).not.toBeNull()
  expect(result!.left, `${label}: 弹窗左侧越出视口`).toBeGreaterThanOrEqual(-1)
  expect(result!.right, `${label}: 弹窗右侧越出视口`).toBeLessThanOrEqual(result!.viewportWidth + 1)
}

async function maybeCapture(page: Page, name: string): Promise<void> {
  const dir = process.env.E2E_CAPTURE_DIR
  if (!dir) return
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: false })
}

test('全站核心表格与表单在极端长数据及桌面/移动端下无溢出且样式统一', async ({ page }) => {
  test.setTimeout(90_000)
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  await loginAsAdmin(page)
  await mockOverflowApis(page)

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })

    // 1. 用户管理页：超长用户名/邮箱/权限/2FA + 新增用户表单弹窗
    await page.goto('/admin/users')
    await expect(page.locator('.user-list-table')).toBeVisible()
    await assertNoViewportOverflow(page, `users / ${viewport.name}`)
    await maybeCapture(page, `users-${viewport.name}`)

    await expect(page.locator('.user-list-table .user-contact-cell__line').first()).toHaveAttribute('title', LONG_EMAIL)
    const userTableMetrics = await page.locator('.user-list-table').evaluate(el => {
      const ths = Array.from(el.querySelectorAll('thead th'))
      const headerWraps = ths.filter(th => getComputedStyle(th).whiteSpace !== 'nowrap').length
      const emailSpan = el.querySelector('tbody .user-contact-cell__line .sm-cell-ellipsis') as HTMLElement | null
      return {
        headerWraps,
        emailTitle: emailSpan?.closest('.user-contact-cell__line')?.getAttribute('title') || '',
        emailOverflow: emailSpan ? getComputedStyle(emailSpan).textOverflow : '',
      }
    })
    expect(userTableMetrics.headerWraps, `users / ${viewport.name}: 表头应保持单行不折行`).toBe(0)
    expect(userTableMetrics.emailTitle).toBe(LONG_EMAIL)
    expect(userTableMetrics.emailOverflow).toBe('ellipsis')

    // 打开新增用户弹窗，验证移动端不越界、输入框为 outlined、校验错误正常可见
    await page.getByRole('button', { name: '新增用户' }).click()
    await expect(page.locator('.v-dialog.v-overlay--active')).toBeVisible()
    await assertNoViewportOverflow(page, `newUser dialog / ${viewport.name}`)
    await assertDialogWithinViewport(page, `newUser dialog / ${viewport.name}`)

    const outlinedCount = await page.locator('.v-dialog.v-overlay--active .v-field--variant-outlined').count()
    expect(outlinedCount, `newUser dialog / ${viewport.name}: 输入框应为 outlined 风格`).toBeGreaterThanOrEqual(5)

    // 触发校验错误，确认错误提示可见且不会把弹窗撑破
    await page.locator('.v-dialog.v-overlay--active').getByRole('button', { name: '新增用户', exact: true }).click()
    await expect(page.locator('.v-dialog.v-overlay--active .v-messages__message').first()).toBeVisible()
    await assertDialogWithinViewport(page, `newUser dialog with errors / ${viewport.name}`)
    await maybeCapture(page, `newuser-dialog-${viewport.name}`)
    await page.locator('.v-dialog.v-overlay--active').getByRole('button', { name: '取消' }).click()

    // 2. 调度任务页：超长 job_id / description / JSON payload
    await page.goto('/admin/scheduler/jobs')
    await expect(page.locator('.scheduler-jobs-table')).toBeVisible()
    await assertNoViewportOverflow(page, `scheduler jobs / ${viewport.name}`)
    const payloadCode = page.locator('.scheduler-jobs-table tbody code.scheduler-jobs-table__payload').first()
    await expect(payloadCode).toBeVisible()
    expect(await payloadCode.getAttribute('title')).toContain(LONG_UNBROKEN)

    // 3. Worker 死信队列页：超长错误堆栈与 payload
    await page.goto('/admin/workers/dlq')
    await expect(page.locator('.worker-dlq-table')).toBeVisible()
    await assertNoViewportOverflow(page, `worker dlq / ${viewport.name}`)
    const errorCell = page.locator('.worker-dlq-error').first()
    await expect(errorCell).toBeVisible()
    expect(await errorCell.getAttribute('title')).toContain(LONG_UNBROKEN)
    await maybeCapture(page, `worker-dlq-${viewport.name}`)

    // 4. 节点列表页（表格视图）：fixed-layout 下相邻列互不重叠
    await page.goto('/node_manager/nodeList')
    await expect(page.getByRole('heading', { name: '节点列表' })).toBeVisible()
    const tableViewBtn = page.locator('button[value="table"], .v-btn-toggle button').last()
    if (await tableViewBtn.isVisible()) {
      await tableViewBtn.click()
    }
    await assertNoViewportOverflow(page, `node list / ${viewport.name}`)
    if (await page.locator('.node-table').isVisible()) {
      const hostCell = page.locator('.node-table tbody .node-table__text-cell').nth(1)
      await expect(hostCell).toHaveAttribute('title', LONG_HOSTNAME)
      const cellOverlaps = await page.locator('.node-table tbody tr').first().evaluate(tr => {
        const tds = Array.from(tr.querySelectorAll('td'))
        let overlaps = 0
        for (let i = 1; i < tds.length; i += 1) {
          const prev = tds[i - 1].getBoundingClientRect()
          const curr = tds[i].getBoundingClientRect()
          if (prev.width > 0 && curr.width > 0 && prev.right > curr.left + 1) {
            overlaps += 1
          }
        }
        return overlaps
      })
      expect(cellOverlaps, `node table / ${viewport.name}: 相邻列单元格不应重叠`).toBe(0)
    }
  }

  // 5. 深色模式下再验证用户管理与调度任务表格渲染无异常且无溢出
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.evaluate(() => {
    window.localStorage.setItem('tenon-theme', 'dark')
  })
  await page.goto('/admin/scheduler/jobs')
  await expect(page.locator('.v-application.v-theme--dark')).toBeVisible()
  await expect(page.locator('.scheduler-jobs-table')).toBeVisible()
  await assertNoViewportOverflow(page, 'scheduler jobs / dark')
  await maybeCapture(page, 'scheduler-jobs-dark')

  expect(pageErrors, '浏览器运行期间不应出现未捕获的页面错误').toEqual([])
})

// Shared primary-list contract: the viewport is a maximum, never a minimum.
// Exercise both Vuetify pagination and the custom page-frame pagination.
test('普通管理列表随内容收缩，长列表保持滚动且分页紧随表格', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 1100 })
  await loginAsAdmin(page)
  await mockOverflowApis(page)

  const schedulerJobs = Array.from({ length: 120 }, (_, index) => ({
    job_id: `scheduler.fixture.${index}`, owner: 'scheduler', source: 'builtin',
    kind: 'interval', schedule: '30s', description: 'fixture', running: false,
  }))
  let jobs = schedulerJobs
  await page.route('**/api/scheduler/overview/**', route => route.fulfill(apiData({
    runner_active: true, total: jobs.length, running: 0, builtin_count: jobs.length,
    plugin_count: 0, jobs,
  })))

  const scheduler = page.locator('.scheduler-jobs-table')
  const wrapper = scheduler.locator(':scope > .v-table__wrapper')
  const footer = scheduler.locator(':scope > .v-data-table-footer')
  await page.goto('/admin/scheduler/jobs')
  await expect(scheduler.locator('tbody tr')).toHaveCount(10)
  await expect(footer).toBeVisible()
  await expect.poll(() => scheduler.evaluate(el => {
    const table = el.querySelector('table')!.getBoundingClientRect()
    const footer = el.querySelector('.v-data-table-footer')!.getBoundingClientRect()
    return Math.abs(footer.top - table.bottom)
  })).toBeLessThanOrEqual(32) // horizontal scrollbar and footer separator
  await expect.poll(() => wrapper.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
  await maybeCapture(page, 'scheduler-natural-height')

  // Reducing the available space must constrain the same list without clipping
  // the footer or losing the sticky table header / keyboard scroll region.
  await page.setViewportSize({ width: 1440, height: 650 })
  await expect.poll(() => wrapper.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(20)
  await expect(wrapper).toHaveAttribute('tabindex', '0')
  await expect.poll(() => footer.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(651)
  const headerBefore = await scheduler.locator('thead th').first().evaluate(el => el.getBoundingClientRect().top)
  await wrapper.evaluate(el => { el.scrollTop = el.scrollHeight })
  await expect.poll(() => wrapper.evaluate(el => el.scrollTop)).toBeGreaterThan(20)
  await expect.poll(() => scheduler.locator('thead th').first().evaluate((el, before) => Math.abs(el.getBoundingClientRect().top - before), headerBefore)).toBeLessThanOrEqual(2)
  await maybeCapture(page, 'scheduler-scroll-bound')

  // Empty states should not reserve a full-height blank surface.
  jobs = []
  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.reload()
  await expect(scheduler.locator('.table-state:not([aria-busy])')).toContainText('暂无')
  await expect.poll(() => scheduler.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(380)

  await page.goto('/admin/users')
  const userFrame = page.locator('.user-manager-layout__table:visible').first()
  await expect(userFrame.locator('.user-list-table tbody tr')).toHaveCount(1)
  await expect(userFrame.locator('.user-pagination-bar')).toBeVisible()
  await expect.poll(() => userFrame.evaluate(el => {
    const table = el.querySelector('table')!.getBoundingClientRect()
    const pagination = el.querySelector('.user-pagination-bar')!.getBoundingClientRect()
    return Math.abs(pagination.top - table.bottom)
  })).toBeLessThanOrEqual(32)
  await maybeCapture(page, 'users-natural-height')

  await page.goto('/admin/workers/dlq')
  const worker = page.locator('.worker-dlq-table')
  await expect(worker.locator('tbody tr')).toHaveCount(1)
  await expect.poll(() => worker.evaluate(el => el.getBoundingClientRect().height - el.querySelector('table')!.getBoundingClientRect().height)).toBeLessThanOrEqual(32)
  await maybeCapture(page, 'worker-natural-height')
  await page.setViewportSize({ width: 390, height: 844 })
  await assertNoViewportOverflow(page, 'worker natural height / mobile')
})
