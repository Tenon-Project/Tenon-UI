import { expect, test, type Page } from '@playwright/test'
import { apiData, loginThroughUi } from './support/auth'

async function visit(page: Page, canManage: boolean) {
  await loginThroughUi(page, { user: { id: 42, userName: 'operator', realName: 'Operator', email: 'operator@example.test', permissions: canManage ? ['package_proxy.read', 'package_proxy.preheat'] : ['package_proxy.read'] } })
  let status = 'resolving'
  let cancels = 0
  let detailCalls = 0
  let listFailure = false
  let detailProgress: Record<string, unknown> | undefined
  let sampleFresh = false
  let detailHold: Promise<void> | undefined
  const row = { job_id: 'one', requested_by: '42', requested_by_display: 'operator', created_at: '2026-01-01T00:00:00Z',
    requirements: [{ name: 'torch', version: '==2.14.1+cu126', direct: false }, { name: 'numpy', version: '>=1.26', direct: false }],
    requirement_count: 2, target: { platform: 'linux', architecture: 'x86_64', python_version: '3.12' },
    source_group: 'CUDA 12.6', source_hosts: ['download.pytorch.org'], file_total: 2, file_ready: 1, file_failed: 0,
    progress: { stage: 'fetch_file', package: 'torch', filename: 'torch-2.14.1+cu126.whl', source: 'download.pytorch.org', downloaded_bytes: 1024, total_bytes: 2048 },
  }
  const failed = { ...row, job_id: 'failed', requirements: [{ name: 'requests', version: '==2.31.0', direct: false }], requirement_count: 1, status: 'failed', failure_code: 'timeout', technical_code: 'ReadTimeout', progress: { ...row.progress, stage: 'resolve_index', package: 'requests', filename: '' }, can_retry: true, can_cancel: false }
  let posted: unknown
  await page.route('**/api/package-proxy/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/preheats/one') && route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ action: 'cancel' })
      cancels++
      status = 'cancel_requested'
      return route.fulfill(apiData({ accepted: true, status }))
    }
    if (path.endsWith('/preheats/one')) {
      detailCalls++
      if (detailHold) await detailHold
      return route.fulfill(apiData({ ...row, ...(detailProgress ? {progress: {...detailProgress, ...(sampleFresh ? {sampled_at:new Date().toISOString()} : {})}} : {}), status, can_cancel: status === 'resolving', items: [{ id: 'a', canonical_name: 'numpy', filename: 'numpy.whl', result: 'skipped', source: 'download.pytorch.org', size_bytes: 1024 }] }))
    }
    if (path.endsWith('/preheats/failed')) return route.fulfill(apiData({ ...failed, items: [] }))
    if (path.endsWith('/preheats') && route.request().method() === 'POST') { posted = route.request().postDataJSON(); return route.fulfill(apiData({ job_id: 'created', status: 'queued' })) }
    if (path.endsWith('/preheats')) { if (listFailure) return route.fulfill({status:503, body:'temporarily unavailable'}); return route.fulfill(apiData([{...row, status, can_cancel: status === 'resolving'}, failed])) }
    if (path.endsWith('/usage')) return route.fulfill(apiData({ used_bytes: 0, ready_files: 0, locked_files: 0, max_cache_bytes: 0, lru_eviction_enabled: true }))
    return route.fulfill(apiData([]))
  })
  await page.goto('/admin/package-proxy')
  return { finish: () => { status = 'cancelled' }, cancels: () => cancels, posted: () => posted,
    failList: () => { listFailure = true }, detailCalls: () => detailCalls,
    progress: (progress: Record<string,unknown>, fresh = false) => { detailProgress = progress; sampleFresh = fresh },
    stale: () => { sampleFresh = false },
    hold: (wait: Promise<void>) => { detailHold = wait }, release: () => { detailHold = undefined },
  }
}

test('真实页面显示请求与失败阶段，并取消当前预热且动态终态', async ({page}, testInfo) => {
  await page.setViewportSize({ width: 1360, height: 900 })
  const state = await visit(page, true)
  await expect(page.getByText('torch==2.14.1+cu126, numpy>=1.26')).toBeVisible()
  await expect(page.getByText('上游读取超时，请检查源站连接后重试。')).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('preheats-list.png'), fullPage:true, animations:'disabled'})
  const row = page.getByRole('row').filter({hasText:'torch==2.14.1+cu126'})
  await row.getByRole('button', {name: '任务详情'}).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('torch-2.14.1+cu126.whl')).toBeVisible()
  await expect(dialog.getByText('复用缓存')).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('preheat-progress.png'), animations:'disabled'})
  await dialog.getByRole('button', {name: '取消预热'}).click()
  await expect(dialog.getByText('取消中', {exact:true}).first()).toBeVisible()
  expect(state.cancels()).toBe(1)
  await expect(dialog.getByRole('button', {name:'取消预热'})).toHaveCount(0)
  state.finish()
  await expect(dialog.getByText('已取消', {exact:true}).first()).toBeVisible()
  await dialog.getByRole('button', {name:'关闭', exact:true}).last().click()
  await page.getByRole('row').filter({hasText:'requests==2.31.0'}).getByRole('button', {name:'任务详情'}).click()
  await expect(dialog.getByText('查询包版本')).toBeVisible()
  await expect(dialog.getByText('上游读取超时，请检查源站连接后重试。')).toBeVisible()
  await expect(dialog.getByRole('button',{name:'重试'})).toBeVisible()
  await dialog.getByText('技术信息',{exact:true}).click()
  await expect(dialog.getByText('ReadTimeout',{exact:true})).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('preheat-failure.png'), animations:'disabled'})
  await dialog.getByRole('button',{name:'关闭',exact:true}).last().click()
  await page.getByRole('button',{name:'新建预热'}).click()
  await expect(page.getByRole('dialog').getByLabel('幂等键',{exact:true})).toHaveCount(0)
  await page.getByRole('dialog').getByLabel('依赖清单').fill('requests==2.31.0')
  await page.getByRole('dialog').getByRole('button',{name:'确定',exact:true}).click()
  await expect.poll(() => state.posted()).toMatchObject({requirements_text:'requests==2.31.0', idempotency_key:expect.any(String)})
})

test('手机只读用户可查看详细失败阶段，不能取消或重试', async ({page}) => {
  await page.setViewportSize({ width:390, height:844 })
  await visit(page, false)
  await expect(page.getByText('requests==2.31.0')).toBeVisible()
  await expect(page.getByRole('button',{name:'取消预热'})).toHaveCount(0)
  await page.getByRole('row').filter({hasText:'requests==2.31.0'}).getByRole('button',{name:'任务详情'}).click()
  await expect(page.getByRole('dialog').getByText('上游读取超时，请检查源站连接后重试。')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button',{name:'重试'})).toHaveCount(0)
})

test('详情独立实时刷新：列表故障、速度和阶段、终态及关闭停止请求', async ({page}, testInfo) => {
  await page.setViewportSize({ width:390, height:844 })
  const state = await visit(page, true)
  const row = page.getByRole('row').filter({hasText:'torch==2.14.1+cu126'})
  await row.getByRole('button', {name:'任务详情'}).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('torch-2.14.1+cu126.whl')).toBeVisible()
  state.failList()
  state.progress({ stage:'fetch_file', package:'torch', filename:'torch-2.14.1+cu126.whl', source:'download.pytorch.org', shared:true,
    received_bytes:8*1024*1024, downloaded_bytes:2*1024*1024, total_bytes:32*1024*1024, download_bps:4*1024*1024, sampled_at:new Date().toISOString() }, true)
  await expect(dialog.getByText('8.0 MB / 32.0 MB')).toBeVisible({timeout:2700})
  await expect(dialog.getByText(/4\.0 MiB\/s/)).toBeVisible()
  await expect(dialog.getByText('正在下载（共享缓存）',{exact:true})).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('preheat-live-mobile.png'), animations:'disabled'})
  state.stale()
  await expect(dialog.getByText(/4\.0 MiB\/s/)).toHaveCount(0,{timeout:5000})
  state.progress({ stage:'read_cache', package:'torch', filename:'torch-2.14.1+cu126.whl', source:'download.pytorch.org', downloaded_bytes:32*1024*1024,total_bytes:32*1024*1024 })
  await expect(dialog.getByText('文件已缓存，读取依赖')).toBeVisible({timeout:3000})
  state.progress({ stage:'resolve_index', package:'numpy', filename:'', source:'pypi.org', downloaded_bytes:0,total_bytes:0 })
  await expect(dialog.getByText('查询包版本')).toBeVisible({timeout:3000})
  await expect(dialog.getByText('torch-2.14.1+cu126.whl')).toHaveCount(0)
  state.finish()
  await expect(dialog.getByText('已取消',{exact:true})).toBeVisible({timeout:3000})
  const terminalCalls = state.detailCalls()
  await page.waitForTimeout(1300)
  expect(state.detailCalls()).toBe(terminalCalls)
  await dialog.getByRole('button',{name:'关闭',exact:true}).last().click()
  await page.waitForTimeout(1300)
  expect(state.detailCalls()).toBe(terminalCalls)
})

test('切换详情使旧请求失效，关闭活动详情不再轮询', async ({page}) => {
  const state = await visit(page, true)
  const row = page.getByRole('row').filter({hasText:'torch==2.14.1+cu126'})
  let release!: () => void
  state.hold(new Promise<void>(resolve => { release = resolve }))
  await row.getByRole('button',{name:'任务详情'}).click()
  await expect.poll(state.detailCalls).toBe(1)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button',{name:'关闭',exact:true}).last().click()
  state.release()
  await page.getByRole('row').filter({hasText:'requests==2.31.0'}).getByRole('button',{name:'任务详情'}).click()
  await expect(dialog.getByText('查询包版本')).toBeVisible()
  release()
  await expect(dialog.getByText('torch-2.14.1+cu126.whl')).toHaveCount(0)
  await page.waitForTimeout(1300)
  expect(state.detailCalls()).toBe(1)
})

test('详情在后台暂停、可见后立即获取新阶段', async ({page}) => {
  const state = await visit(page, true)
  await page.getByRole('row').filter({hasText:'torch==2.14.1+cu126'}).getByRole('button',{name:'任务详情'}).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('torch-2.14.1+cu126.whl')).toBeVisible()
  // Trigger the actual DOM visibility listener with a controlled document state.
  await page.evaluate(() => { Object.defineProperty(document,'hidden',{ configurable:true, value:true }); document.dispatchEvent(new Event('visibilitychange')) })
  const hiddenCalls = state.detailCalls()
  await page.waitForTimeout(1400)
  expect(state.detailCalls()).toBe(hiddenCalls)
  state.progress({stage:'resolve_index',package:'next-package',filename:'',source:'pypi.org',downloaded_bytes:0,total_bytes:0})
  await page.evaluate(() => { Object.defineProperty(document,'hidden',{ configurable:true, value:false }); document.dispatchEvent(new Event('visibilitychange')) })
  await expect(dialog.getByText('next-package',{exact:true})).toBeVisible({timeout:950})
  await dialog.getByRole('button',{name:'关闭',exact:true}).last().click()
})
