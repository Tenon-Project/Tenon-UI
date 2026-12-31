import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const browser = await chromium.launch()
const owner = process.env.TENON_BROWSER_GATEWAY_POLICY_OWNER
const routeId = process.env.TENON_BROWSER_GATEWAY_ROUTE_ID
assert.ok(owner && routeId, 'isolated seeded fixtures required')
const pathname = res => new URL(res.url()).pathname
const waitMutation = (page, method, path) => page.waitForResponse(res =>
  pathname(res) === path && res.request().method() === method)
async function guardConfirm(page) {
  await page.locator('[data-test="guard-confirm-btn"]').click()
}

try {
  for (const [name, width] of [['gatewayadmin', 1440], ['gatewayviewer', 390], ['gatewayuser', 390]]) {
    const page = await browser.newPage({
      baseURL: process.argv[2], viewport: { width, height: 900 }, locale: 'zh-CN', colorScheme: 'dark',
    })
    const gatewayResponses = []
    const pageErrors = []
    page.on('pageerror', error => pageErrors.push(error.message))
    page.on('response', res => {
      if (pathname(res).startsWith('/api/plugins/gateway/')) gatewayResponses.push([pathname(res), res.status()])
    })
    try {
      await page.goto('/login', { waitUntil: 'domcontentloaded' })
      await page.getByPlaceholder(/用户名|Enter username/i).first().fill(name)
      await page.getByPlaceholder(/密码|Enter password/i).first().fill(process.env.TENON_BROWSER_PASSWORD)
      await page.locator('.login-submit').first().click()
      await page.waitForURL(url => !url.pathname.includes('/login'))
      if (name === 'gatewayadmin') {
        const routes = page.waitForResponse(res => pathname(res) === '/api/plugins/gateway/routes')
        await page.goto('/plugins/gateway', { waitUntil: 'domcontentloaded' })
        assert.equal((await routes).status(), 200)
        await page.getByTestId('plugin-gateway-page').waitFor()
        const policies = page.waitForResponse(res => pathname(res) === '/api/plugins/gateway/policies')
        await page.getByTestId('tab-policies').click()
        assert.equal((await policies).status(), 200)
        await page.getByTestId('create-policy-btn').click()
        const dialog = page.getByTestId('gateway-policy-dialog')
        await dialog.waitFor()
        assert.equal(await page.getByTestId('policy-save-btn').isDisabled(), true)
        await page.getByTestId('policy-plugin-id-input').locator('input').fill(owner)
        await page.getByTestId('policy-service-input').locator('input').fill('preview')
        await dialog.getByLabel(/绑定名|Binding Name/i).nth(1).fill('local_pool')
        assert.equal(await page.getByTestId('policy-save-btn').isEnabled(), true)
        const createdResponse = waitMutation(page, 'POST', '/api/plugins/gateway/policies')
        await page.getByTestId('policy-save-btn').click()
        await guardConfirm(page)
        const created = await createdResponse
        assert.equal(created.status(), 201, 'policy creation through normal Guard')
        const policy = (await created.json()).data
        assert.equal(policy.owner_plugin_id, owner)
        assert.equal(policy.version, 1)
        assert.ok(policy.approval_ref)
        await dialog.waitFor({state:'hidden'})
        await page.getByTestId('policy-edit-btn-' + policy.id).waitFor()
        // Narrow-screen actual editor, save a finite grace period, then disable it.
        await page.setViewportSize({ width: 390, height: 844 })
        await page.getByTestId('policy-edit-btn-' + policy.id).click()
        await dialog.waitFor()
        await page.getByTestId('policy-outage-mode-select').click()
        await page.getByRole('option', {name:/\(grace\)/i}).click()
        await page.getByTestId('policy-grace-seconds-input').locator('input').fill('30')
        const patchPath = '/api/plugins/gateway/policies/' + policy.id
        const patch = waitMutation(page, 'PATCH', patchPath)
        await page.getByTestId('policy-save-btn').click()
        await guardConfirm(page)
        const patched = await patch
        assert.equal(patched.status(), 200)
        const newPolicy = (await patched.json()).data
        assert.equal(newPolicy.version, 2)
        assert.equal(newPolicy.grace_seconds, 30)
        await dialog.waitFor({state:'hidden'})
        await page.getByTestId('policy-edit-btn-' + policy.id).click()
        await page.getByTestId('policy-enabled-switch').click()
        const disabled = waitMutation(page, 'PATCH', patchPath)
        await page.getByTestId('policy-save-btn').click()
        await guardConfirm(page)
        assert.equal((await disabled).status(), 200)
        await dialog.waitFor({state:'hidden'})
        await page.reload()
        await page.getByTestId('tab-policies').waitFor()
        await page.getByTestId('tab-routes').click()
        await page.getByTestId('gateway-refresh-btn').click()
        await page.getByTestId('route-row-' + routeId).waitFor()
        await page.getByTestId('route-detail-btn-' + routeId).click()
        await page.getByTestId('route-detail-dialog').waitFor()
        assert.ok((await page.getByTestId('route-detail-dialog').innerText()).includes(routeId))
        await page.keyboard.press('Escape')
        await page.getByTestId('route-revoke-btn-' + routeId).click()
        await page.getByTestId('route-revoke-reason-input').locator('input').fill('isolated browser acceptance')
        const rev = waitMutation(page, 'POST', '/api/plugins/gateway/routes/' + routeId + '/revoke')
        await page.getByTestId('route-revoke-confirm-btn').click()
        await guardConfirm(page)
        const revoked = await rev
        assert.equal(revoked.status(), 202)
        assert.equal((await revoked.json()).data.state, 'revoked')
        await page.getByTestId('route-revoke-dialog').waitFor({state:'hidden'})
        await page.getByTestId('route-revoke-btn-' + routeId).waitFor({state:'hidden'})
        assert.ok(gatewayResponses.every(([, status]) => [200,201,202].includes(status)), JSON.stringify(gatewayResponses))
        console.log('admin: real desktop create, mobile update/disable, detail and revoke, all normal Guard confirmed')
      } else if (name === 'gatewayviewer') {
        await page.goto('/plugins/gateway', { waitUntil: 'domcontentloaded' })
        await page.getByTestId('route-row-' + routeId).waitFor()
        assert.equal(await page.getByTestId('create-policy-btn').count(), 0)
        assert.equal(await page.getByTestId('route-revoke-btn-' + routeId).count(), 0)
        await page.getByTestId('tab-policies').click()
        await page.getByTestId('policies-table').waitFor()
        assert.equal(await page.locator('[data-testid^="policy-edit-btn-"]').count(), 0)
        assert.ok(gatewayResponses.every(([, status]) => status === 200))
        console.log('viewer: mobile view-only policies/routes, no write controls')
      } else {
        await page.goto('/plugins/gateway', { waitUntil: 'domcontentloaded' })
        await page.getByText(/无权访问|没有权限|权限不足|403|无访问权限|permission|denied/i).first().waitFor({ timeout: 8000 })
        assert.ok(!new URL(page.url()).pathname.includes('/login'))
        assert.equal(await page.getByTestId('plugin-gateway-page').count(), 0)
        assert.deepEqual(gatewayResponses, [])
        console.log('ordinary: direct page denied, no management API calls')
      }
      assert.deepEqual(pageErrors, [])
    } catch (error) {
      console.log(name, new URL(page.url()).pathname, (await page.locator('body').innerText()).slice(0, 500), gatewayResponses)
      throw error
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
