import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { apiData, loginThroughUi } from './support/auth'

const plugin = 'training-core'
const root = resolve(process.cwd(), '../src/plugins/training/training-core/frontend')
const projectId = '123e4567-e89b-12d3-a456-426614174001'
const datasetId = '123e4567-e89b-12d3-a456-426614174002'
const confirmationId = '123e4567-e89b-12d3-a456-426614174003'
const routePath = `/plugins/${plugin}/projects/:projectId/datasets`
const pagePath = routePath.replace(':projectId', projectId)
const meta = { plugin_id: plugin, plugin_name: 'Training Core', component_name: 'TrainingDatasetList', component_type: 'page',
  entry_file: 'TrainingDatasetList.vue', route_path: routePath, title: '数据集',
  required_permission: 'plugin.training-core.dataset.read', frontend_dependencies: ['vue-router'] }
const user = { id: 9, userName: 'fixture', realName: 'Fixture', email: 'fixture@example.test',
  enable2FA: false, isNewUser: false, roleId: null, roleIds: [], roleName: null,
  permissions: ['guard.center.access', 'plugin.training-core.dataset.read', 'plugin.training-core.dataset.write'] }
const dataset = { id: datasetId, project_id: projectId, name: '专项训练2', version_count: 1,
  latest_file_count: 2, latest_size_bytes: 1024, latest_version: 'v1', latest_version_id: 'v1', default_branch_name: 'main' }

test('本人确认在原数据集页弹窗，直接提交并等待真实业务执行状态后刷新，320px 不溢出', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await loginThroughUi(page, { user, redirectTo: '/' })
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  let deleted = false
  let submissions = 0
  let confirms = 0
  let lists = 0
  let executionChecks = 0
  await page.route(/^https?:\/\/[^/]+\/api\//, async route => {
    const path = new URL(route.request().url()).pathname
    const method = route.request().method()
    if (path === '/api/install/status') return route.fulfill(apiData({ installed: true }))
    if (path === '/api/auth/status') return route.fulfill(apiData({ authenticated: true, user_id: user.id }))
    if (path === '/api/users/me') return route.fulfill(apiData(user))
    if (path === '/api/settings/server-config') return route.fulfill(apiData({ init: true, installed: true, webSite_name: 'Tenon', forceTwoFactorBind: false }))
    if (path === '/api/plugins/') return route.fulfill(apiData([{ id: plugin, name: 'Training Core', status: 'enabled', desired_status: 'enabled', loaded: true }]))
    if (path === '/api/plugins/components' || path === '/api/plugins/training-core/frontend') return route.fulfill(apiData([meta]))
    if (path.startsWith('/api/plugins/training-core/static/')) {
      const file = resolve(root, decodeURIComponent(path.slice('/api/plugins/training-core/static/'.length)))
      if (!file.startsWith(root + sep)) return route.fulfill({ status: 404 })
      try { return route.fulfill({ status: 200, contentType: 'text/plain', body: await readFile(file, 'utf8') }) }
      catch { return route.fulfill({ status: 404 }) }
    }
    if (path === `/api/plugins/training-core/projects/${projectId}/datasets`) {
      lists++
      return route.fulfill(apiData({ list: deleted ? [] : [dataset], maxPage: deleted ? 0 : 1, currentPage: 1 }))
    }
    if (path === `/api/plugins/training-core/datasets/${datasetId}/delete` && method === 'POST') {
      submissions++
      return route.fulfill(apiData({ deleted: false, state: 'pending_approval', approval_id: confirmationId }))
    }
    if (path === '/api/guard/confirmations') {
      if (confirms && ++executionChecks >= 2) deleted = true
      const status = deleted ? 'succeeded' : confirms ? 'dispatched' : 'challenged'
      return route.fulfill(apiData({ items: [{ id: confirmationId, mode: 'async', can_reissue: status === 'challenged', status }], total: 1, page: 1 }))
    }
    if (path === `/api/guard/confirmations/${confirmationId}/reissue-link`) return route.fulfill(apiData({ ticket: 'fixture-ticket', url: '/guard/act/fixture-ticket', expires_in_seconds: 300 }))
    if (path === '/api/guard/act/fixture-ticket' && method === 'GET') return route.fulfill(apiData({
      id: confirmationId, kind_id: 'plugin.training-core.dataset_delete', summary: '删除数据集 专项训练2',
      risk: 2, strength: 'type_phrase', step_up_required: false, confirmation_phrase: 'DELETE-DATASET',
      payload_hash: 'c'.repeat(64), preview: null,
    }))
    if (path === '/api/guard/act/fixture-ticket' && method === 'POST') {
      expect(route.request().postDataJSON().phrase).toBe('DELETE-DATASET')
      confirms++
      return route.fulfill(apiData({ guard_id: confirmationId, kind_id: 'plugin.training-core.dataset_delete', payload_hash: 'c'.repeat(64), revision: 1, actor_user_id: 9, token: 'fixture-receipt' }))
    }
    return route.fulfill(apiData([]))
  })
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto(pagePath)
  await expect(page.getByText('专项训练2', { exact: true }).filter({ visible: true })).toBeVisible({ timeout: 60_000 })
  await page.locator('.training-datasets__mobile-card-actions').getByRole('button', { name: '删除', exact: true }).click({ timeout: 20000 })
  await expect(page.locator('[data-test="server-confirm-dialog"]')).toBeVisible()
  await page.locator('.server-confirm-dialog__confirm').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-test="guard-card-shell"]')).toBeVisible({ timeout: 20_000 })
  expect(new URL(page.url()).pathname).toBe(pagePath)
  const shell = dialog.locator('[data-test="guard-card-shell"]')
  while (await shell.locator('[data-test="wizard-next-btn"]').isVisible()) await shell.locator('[data-test="wizard-next-btn"]').click()
  await expect(shell.locator('[data-test="confirm-phrase-input"] input')).toBeVisible()
  await expect(shell.locator('[data-test="guard-confirm-btn"]')).toBeDisabled()
  await page.screenshot({ path: testInfo.outputPath('guard-inline-320.png') })
  const bounds = await shell.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320)
  await shell.locator('[data-test="confirm-phrase-input"] input').fill('DELETE-DATASET')
  await shell.locator('[data-test="guard-confirm-btn"]').click()
  await expect.poll(() => confirms).toBe(1)
  await expect(page.getByText('专项训练2', { exact: true }).filter({ visible: true })).toHaveCount(0)
  expect(executionChecks).toBeGreaterThanOrEqual(2)
  expect(submissions).toBe(1)
  expect(lists).toBeGreaterThanOrEqual(2)
  expect(new URL(page.url()).pathname).toBe(pagePath)
})
