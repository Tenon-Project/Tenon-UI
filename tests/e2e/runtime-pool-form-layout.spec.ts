import { expect, test, type Page } from '@playwright/test'
import type { RuntimePool, RuntimePoolWrite } from '../../src/shared/api/workspace_runtime'

// These fixtures exercise the real runtime settings route and Vuetify dialog.
// Every API request, including mutation requests, is fulfilled locally.
const apiData = (data: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 1, data }) })
const uid = '10000000-0000-4000-8000-000000000001'
const otherUid = '10000000-0000-4000-8000-000000000002'
const digest = (index: number) => 'sha256:' + index.toString(16).padStart(4, '0') + 'a'.repeat(60)
const images = Array.from({ length: 30 }, (_, index) => ({
  digest: digest(index + 1),
  label: `registry.example.test:15090/tenon/managed-workspace-images/ws-${index + 1}:4.150.0 (x86_64)`,
}))
const pool: RuntimePool = {
  id: uid, name: 'Fixture Pool', enabled: true, priority: 75, target_kind: 'panel_local',
  node_group_id: null, fixed_node_id: null, dedicated_host_ids: [],
  architectures: ['x86_64', 'arm64'], label_selector: { location: 'rack-a', role: 'workspace' },
  security_mode: 'trusted_single_tenant', security_profile_version: 1, storage_mode: 'node_local',
  allowed_image_digests: [...images.slice(0, 29).map(image => image.digest), digest(999)],
  pre_pull_images: false, cpu_capacity_millicores: 6500, memory_capacity_bytes: 32 * 1024 ** 3,
  disk_capacity_bytes: 120 * 1024 ** 3, max_running: 6, max_starting: 2,
  network_policy: { fixture: { keep: true } }, allow_fallback: true, fallback_pool_id: otherUid,
  health: 'healthy', draining: false, drain_reason: '',
}

async function setup(page: Page, colorScheme: 'light' | 'dark') {
  const mutations: Array<{ path: string, body: RuntimePoolWrite }> = []
  await page.emulateMedia({ colorScheme })
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (!path.startsWith('/api/')) return route.continue()
    if (path === '/api/install/status') return route.fulfill(apiData({ installed: true }))
    if (path === '/api/auth/status') return route.fulfill(apiData({ authenticated: true, user_id: 42 }))
    if (path === '/api/users/me') return route.fulfill(apiData({ id: 42, userName: 'fixture', realName: 'Fixture admin', permissions: ['setting.manage', 'runtime.manage'], enable2FA: false, isNewUser: false }))
    if (path === '/api/settings/server-config') return route.fulfill(apiData({ init: true, installed: true, webSite_name: 'Tenon', forceTwoFactorBind: false }))
    if (path === '/api/settings/schema') return route.fulfill(apiData({ navigation: [], sections: {} }))
    if (path === '/api/runtime/hosts') return route.fulfill(apiData([]))
    if (path === '/api/runtime/pools') return route.fulfill(apiData([pool, { ...pool, id: otherUid, name: 'Fallback pool', allowed_image_digests: [images[0].digest] }]))
    if (path === '/api/runtime/placement-targets') return route.fulfill(apiData({ nodes: [], node_groups: [] }))
    if (path === '/api/runtime/ready-images') return route.fulfill(apiData(images))
    if (route.request().method() === 'POST' && (/^\/api\/runtime\/pools\/[^/]+\/update$/.test(path) || path === '/api/runtime/pools/create')) {
      mutations.push({ path, body: route.request().postDataJSON() })
      return route.fulfill(apiData(pool))
    }
    return route.fulfill(apiData([]))
  })
  await page.goto('/login')
  await page.evaluate(() => {
    const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJydW50aW1lLXBvb2wtZml4dHVyZSJ9.signature'
    localStorage.setItem('tenon-locale', 'zh-CN')
    localStorage.setItem('authStorageMode', 'session')
    localStorage.setItem('tenon-theme', 'system')
    sessionStorage.setItem('accessToken', token)
    sessionStorage.setItem('loginStatus', 'true')
    localStorage.setItem('accessToken', token)
    localStorage.setItem('loginStatus', 'true')
  })
  await page.goto('/admin/settings/workspace-runtime')
  await expect(page.getByRole('button', { name: '资源池', exact: true })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: '资源池', exact: true }).click()
  await expect(page.getByText('Fixture Pool', { exact: true })).toBeVisible()
  return mutations
}

async function assertDialogGeometry(page: Page) {
  const card = page.locator('.runtime-pool-card')
  const body = card.locator('.runtime-pool-body')
  await expect(card).toBeVisible()
  await expect(card.getByRole('button', { name: '保存', exact: true })).toBeVisible()
  await expect(card.getByRole('button', { name: '取消', exact: true })).toBeVisible()
  await expect.poll(async () => card.evaluate(el => {
    const b = el.getBoundingClientRect()
    return b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1
  })).toBe(true)
  const box = await card.getByRole('button', { name: '保存', exact: true }).boundingBox()
  expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
  expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  return { card, body }
}

test.setTimeout(90_000)

test('resource pool editor keeps a long image allowlist usable on desktop and narrow dark mode, with exact save payload', async ({ page, context }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const mutations = await setup(page, 'light')
  await page.getByRole('row').filter({ hasText: 'Fixture Pool' }).getByRole('button', { name: '编辑', exact: true }).click()
  const { card, body } = await assertDialogGeometry(page)
  await expect(card).toContainText('编辑资源池')
  await expect(card.locator('.runtime-pool-section')).toHaveCount(6)
  await expect(card.locator('.runtime-pool-section h3')).toHaveText(['基本信息', '部署位置与隔离', '资源上限', '可用运行镜像', '主机匹配标签', '调度策略'])
  await expect(card.getByLabel('名称', { exact: true }).first()).toHaveValue(pool.name)
  const rows = card.locator('.runtime-pool-image-row')
  const list = card.locator('.runtime-pool-image-list')
  await expect(rows).toHaveCount(30)
  await expect(rows.last()).toContainText('历史已选镜像')
  const first = rows.first().locator('.runtime-pool-image-digest')
  await expect(first).toHaveAttribute('title', images[0].digest)
  expect((await first.textContent())!.length).toBeLessThan(images[0].digest.length)
  expect(await list.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollWidth - el.clientWidth <= 1)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('pool-edit-desktop-light.png'), animations: 'disabled' })
  await list.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('pool-edit-desktop-light-images.png'), animations: 'disabled' })

  await rows.first().getByRole('button', { name: /复制.*摘要|复制.*Digest|复制.*镜像/i }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(images[0].digest)
  await expect(card.getByRole('status')).toContainText('已复制完整摘要')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(card).toHaveClass(/v-theme--dark/)
  await assertDialogGeometry(page)
  await body.evaluate(el => { el.scrollTop = 0 })
  await page.screenshot({ path: testInfo.outputPath('pool-edit-mobile-dark-top.png'), animations: 'disabled' })
  await list.scrollIntoViewIfNeeded()
  const firstName = rows.first().locator('.runtime-pool-image-name')
  await expect(firstName).toHaveText('ws-1:4.150.0 (x86_64)')
  await expect(firstName).toHaveAttribute('title', images[0].label)
  await expect(rows.nth(1).locator('.runtime-pool-image-name')).toHaveText('ws-2:4.150.0 (x86_64)')
  await page.screenshot({ path: testInfo.outputPath('pool-edit-mobile-dark-images.png'), animations: 'disabled' })
  await card.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => mutations.length).toBe(1)
  const { id, security_profile_version, health, draining, drain_reason, ...write } = pool
  expect(mutations[0]).toEqual({ path: `/api/runtime/pools/${uid}/update`, body: write })
  await expect(page.getByText('运行时配置已保存', { exact: true })).toBeVisible()
})

test('resource pool create form preserves its default values and submits the selected full digest', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const mutations = await setup(page, 'light')
  await page.getByRole('button', { name: '添加资源池', exact: true }).click()
  const { card } = await assertDialogGeometry(page)
  await expect(card).toContainText('添加资源池')
  await card.getByLabel('名称', { exact: true }).first().fill('New fixture pool')
  await page.screenshot({ path: testInfo.outputPath('pool-create-desktop-light.png'), animations: 'disabled' })
  const picker = card.getByLabel('可用运行镜像', { exact: true })
  await picker.fill(images[29].digest)
  await page.getByRole('option').filter({ hasText: /ws-30:4\.150\.0/ }).click()
  await page.keyboard.press('Escape')
  await card.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => mutations.length).toBe(1)
  expect(mutations[0]).toEqual({ path: '/api/runtime/pools/create', body: {
    name: 'New fixture pool', enabled: true, priority: 100, target_kind: 'dedicated_hosts',
    node_group_id: null, fixed_node_id: null, dedicated_host_ids: [], architectures: ['x86_64'],
    label_selector: {}, security_mode: 'hostile_multi_tenant', storage_mode: 'node_local',
    allowed_image_digests: [images[29].digest], pre_pull_images: true,
    cpu_capacity_millicores: 8000, memory_capacity_bytes: 16 * 1024 ** 3,
    disk_capacity_bytes: 200 * 1024 ** 3, max_running: 8, max_starting: 2,
    network_policy: {}, allow_fallback: false, fallback_pool_id: null,
  } })
})
