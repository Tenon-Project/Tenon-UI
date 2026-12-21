import { expect, test, type Page } from '@playwright/test'
import { apiData, loginThroughUi } from './support/auth'

async function visit(page: Page, permissions: string[]) {
  await loginThroughUi(page, { user: {
    id: 91, userName: 'pip-operator', realName: 'Operator', email: 'pip@example.test', permissions,
  } })
  await page.route('**/api/package-proxy/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/groups/public')) return route.fulfill(apiData({
      group_id: 'public', name: 'Public', policy_revision: 2,
      mirrors: [{ index_url: 'https://pypi.org/simple/', health_status: 'healthy', has_credentials: true }],
    }))
    if (path.endsWith('/groups')) return route.fulfill(apiData([{
      group_id: 'public', name: 'Public', policy_revision: 2, enabled: true, is_default: true,
      mirror_count: 1, index_hosts: ['https://pypi.org'], file_hosts: ['https://files.pythonhosted.org'],
    }]))
    if (path.endsWith('/usage')) return route.fulfill(apiData({
      used_bytes: 100, ready_files: 1, locked_files: 0, max_cache_bytes: 0, lru_eviction_enabled: true,
    }))
    if (path.endsWith('/artifacts')) return route.fulfill(apiData([
      { id: '1', filename: 'demo.whl', size: 100, locked: false },
    ]))
    return route.fulfill(apiData([]))
  })
  await page.goto('/admin/package-proxy')
}

test('只读用户可以查询缓存，不能修改源组或锁定文件', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await visit(page, ['package_proxy.read'])
  await expect(page.getByText('Public', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '新建源组' })).toHaveCount(0)
  await page.getByText('缓存文件', { exact: true }).last().click()
  await expect(page.getByText('demo.whl')).toBeVisible()
  await expect(page.getByRole('button', { name: '锁定', exact: true })).toHaveCount(0)
})

test('管理用户可以打开源组表单并配置索引与文件来源', async ({ page }) => {
  await visit(page, ['package_proxy.read', 'package_proxy.configure'])
  await page.getByRole('button', { name: '新建源组' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: /索引地址/ }).fill('https://pypi.org')
  await dialog.getByRole('textbox', { name: /文件来源/ }).fill('https://files.pythonhosted.org')
  await expect(dialog.getByRole('textbox', { name: /文件来源/ })).toHaveValue('https://files.pythonhosted.org')
})

test('替换凭证携带版本，关闭后清空输入', async ({ page }) => {
  await visit(page, ['package_proxy.read', 'package_proxy.configure'])
  await page.getByRole('button', { name: /详[情细]/ }).first().click()
  const open = page.getByRole('button', { name: '替换凭证' })
  await open.click()
  const dialog = page.getByRole('dialog').last()
  await dialog.getByLabel('镜像用户名').fill('operator')
  await dialog.getByLabel('镜像密码或令牌').fill('temporary')
  const pending = page.waitForRequest(req => req.method() === 'PUT' && req.url().endsWith('/groups/public/mirrors'))
  await dialog.getByRole('button', { name: '保存' }).click()
  expect((await pending).postDataJSON()).toEqual({
    expected_revision: 2, index_url: 'https://pypi.org/simple/', username: 'operator', secret: 'temporary',
  })
  await open.click()
  await expect(dialog.getByLabel('镜像密码或令牌')).toHaveValue('')
})

test('预热详情自动显示完成状态', async ({ page }) => {
  await visit(page, ['package_proxy.read'])
  let reads = 0
  const row = { job_id: 'one', requested_by: 'operator', created_at: '2026-01-01T00:00:00Z' }
  await page.route('**/api/package-proxy/preheats', route =>
    route.fulfill(apiData([{ ...row, status: reads ? 'succeeded' : 'downloading' }])))
  await page.route('**/api/package-proxy/preheats/one', route =>
    route.fulfill(apiData({ ...row, status: reads++ ? 'succeeded' : 'downloading', items: [] })))
  await page.reload()
  await page.getByRole('button', { name: '任务详情' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('下载中')).toBeVisible()
  await expect(dialog.getByText('完成', { exact: true })).toBeVisible()
})

test('清理确认携带回执，任务结束后更新缓存列表', async ({ page }) => {
  await visit(page, ['package_proxy.read', 'package_proxy.cleanup'])
  await page.getByText('缓存文件', { exact: true }).last().click()
  await expect(page.getByText('demo.whl')).toBeVisible()
  await page.route('**/api/guard/preflight', route =>
    route.fulfill(apiData({ outcome: 'pass', receipt: { token: 'once' } })))
  await page.route('**/api/package-proxy/cleanup*', route => route.fulfill(apiData(
    route.request().method() === 'POST' ? { accepted: true, ticket: 'task' }
      : { status: 'done', evicted: 1, freed_bytes: 100, failed_skipped: 0 })))
  await page.route('**/api/package-proxy/artifacts*', route => route.fulfill(apiData([])))
  await page.getByRole('button', { name: '清理缓存' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('spinbutton').fill('1')
  const pending = page.waitForRequest(req => req.url().endsWith('/package-proxy/cleanup'))
  await dialog.getByRole('button', { name: '清理缓存' }).click()
  const request = await pending
  expect(request.headers()['x-guard-receipt']).toBe('once')
  expect(request.postDataJSON()).toEqual({ target_free_bytes: 1048576 })
  await expect(page.getByText('demo.whl')).toHaveCount(0)
})
