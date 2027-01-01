import { expect, test } from '@playwright/test'
import { apiData, loginThroughUi } from './support/auth'

test('push dialog automatically issues and syncs actual registry metadata without form fields', async ({ page }, testInfo) => {
  const user = { id: 1, userName: 'push-admin', realName: 'Push Admin', email: 'admin@example.test', permissions: ['*'] }
  let issued = 0
  let polled = 0
  let listRefreshes = 0
  const base = { id: 'push-fixture', status: 'active', username: 'push-user', registry_host: 'registry.test:18443', auto_scope: true }
  await loginThroughUi(page, { user })
  await page.route(/\/api\/container-images(?:\/|\?|$)/, route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/container-images/push-sessions' && route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ auto_scope: true })
      issued++
      return route.fulfill(apiData({ ...base, password: 'fixture-credential', repository: '', published_pushes: {} }))
    }
    if (path === '/api/container-images/push-sessions/push-fixture') {
      polled++
      return route.fulfill(apiData({ ...base, repository: 'team/my-image', tag: 'v7', published_pushes: {
        v7: { image_id: 'real-image', digest: 'sha256:' + 'a'.repeat(64) },
      } }))
    }
    if (path === '/api/container-images' || path === '/api/container-images/') listRefreshes++
    expect(route.request().method()).toBe('GET')
    return route.fulfill(apiData({ list: [], maxPage: 1, currentPage: 1 }))
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/admin/container-images')
  await page.getByRole('button', { name: '上传镜像', exact: true }).click()
  const modal = page.locator('[data-test="container-image-push-dialog"]')
  await expect(modal).toBeVisible()
  await expect(modal.getByText(/docker login registry.test:18443/)).toBeVisible()
  await expect(modal.locator('input, select, textarea')).toHaveCount(0)
  await expect(modal).not.toContainText('fixture-credential')
  await expect(modal).not.toContainText('docker tag')
  await expect(modal).not.toContainText('Docker Hub')
  expect(issued).toBe(1)
  await page.screenshot({ path: testInfo.outputPath('push-desktop.png') })
  await expect(modal.locator('[data-test="container-image-push-published"]')).toContainText('team/my-image:v7')
  expect(polled).toBeGreaterThan(0)
  await expect.poll(() => listRefreshes).toBeGreaterThan(1)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => modal.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: testInfo.outputPath('push-mobile.png') })
  await modal.getByRole('button', { name: '关闭', exact: true }).last().click()
  await expect(modal).not.toBeVisible()
})
