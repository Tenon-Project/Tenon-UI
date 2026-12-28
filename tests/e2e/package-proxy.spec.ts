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
      mirror_count: 1, mirror_urls: ['https://pypi.org/simple/'], index_hosts: ['https://pypi.org'], file_hosts: ['https://files.pythonhosted.org'],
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

test('管理用户仅需配置 index-url，且提交不要求或覆写旧域名授权', async ({ page }) => {
  await visit(page, ['package_proxy.read', 'package_proxy.configure'])
  await expect(page.getByText('https://pypi.org/simple/', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '新建源组' }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '组标识' }).fill('cuda126-stack')
  await dialog.getByRole('textbox', { name: '显示名称' }).fill('CUDA 12.6 package index')
  const urls = 'https://download.pytorch.org/whl/cu126\nhttps://pypi.org/simple/'
  await dialog.getByRole('textbox', { name: 'index-url' }).fill(urls)
  await expect(dialog.getByRole('textbox', { name: /文件来源|下载域名|包索引域名/ })).toHaveCount(0)
  const created = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/package-proxy/groups'))
  await dialog.getByRole('button', { name: '保存' }).click()
  expect((await created).postDataJSON()).toEqual({
    group_id: 'cuda126-stack', name: 'CUDA 12.6 package index',
    index_urls: urls.split('\n'), enabled: true, is_default: false,
  })
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('textbox', { name: 'index-url' })).toHaveValue('https://pypi.org/simple/')
  await expect(dialog.getByRole('textbox', { name: '组标识' })).toHaveAttribute('readonly', '');
  await dialog.getByRole('textbox', { name: '显示名称' }).fill('Public packages')
  const renamed = page.waitForRequest(req => req.method() === 'PUT' && req.url().endsWith('/groups/public'))
  await dialog.getByRole('button', { name: '保存' }).click()
  expect((await renamed).postDataJSON()).toEqual({ expected_revision: 2, name: 'Public packages', enabled: true, is_default: true })
})

test('缓存分页准确识别20条满页、搜索和清理后的最后有效页', async ({ page }) => {
  await visit(page, ['package_proxy.read'])
  let count = 120
  await page.route('**/api/package-proxy/artifacts*', route => {
    const query = new URL(route.request().url()).searchParams
    const size = Number(query.get('pageSize') || 20)
    const number = Number(query.get('page') || 1)
    const q = query.get('q') || ''
    const rows = Array.from({ length: count }, (_, i) => ({
      id: String(i + 1), filename: (i < 3 ? 'needle-' : 'demo-') + (i + 1) + '.whl', size: 100, locked: false,
    })).filter(file => file.filename.includes(q))
    return route.fulfill(apiData(rows.slice((number - 1) * size, number * size)))
  })
  await page.route('**/api/package-proxy/usage', route => route.fulfill(apiData({
    used_bytes: count * 100, ready_files: count, locked_files: 0, max_cache_bytes: 0, lru_eviction_enabled: true,
  })))
  await page.getByRole('button', { name: '刷新', exact: true }).first().click()
  await page.locator('.pp-cache-toggle').click()
  const label = page.locator('.pp-pagination__label')
  const next = page.locator('.pp-pagination button').nth(1)
  const previous = page.locator('.pp-pagination button').first()
  const files = page.locator('.pp-file-row')
  await expect(files).toHaveCount(20)
  for (let n = 2; n <= 6; n++) {
    await next.click()
    await expect(label).toHaveText(`第 ${n} 页`)
    await expect(files).toHaveCount(20)
  }
  await expect(next).toBeDisabled()
  count = 119
  await page.getByRole('button', { name: '刷新', exact: true }).first().click()
  await expect(files).toHaveCount(19)
  await expect(next).toBeDisabled()
  count = 61
  await page.getByRole('button', { name: '刷新', exact: true }).first().click()
  await expect(label).toHaveText('第 4 页')
  await expect(files).toHaveCount(1)
  await expect(next).toBeDisabled()
  const search = page.locator('.pp-cache-search input')
  await search.fill('needle')
  await search.press('Enter')
  await expect(label).toHaveText('第 1 页')
  await expect(files).toHaveCount(3)
  await expect(previous).toBeDisabled()
  await expect(next).toBeDisabled()
  await search.fill('')
  await search.press('Enter')
  await expect(files).toHaveCount(20)
  await next.click()
  await expect(label).toHaveText('第 2 页')
  count = 0
  await page.getByRole('button', { name: '刷新', exact: true }).first().click()
  await expect(label).toHaveText('第 1 页')
  await expect(files).toHaveCount(0)
  await expect(previous).toBeDisabled()
  await expect(next).toBeDisabled()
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
