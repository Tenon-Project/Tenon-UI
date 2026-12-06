import { test, expect } from '@playwright/test'

test.describe('Token storage security', () => {
  test('tokens are not exposed in console', async ({ page }) => {
    const logs: string[] = []
    page.on('console', msg => logs.push(msg.text()))
    await page.goto('/login')
    const tokenLeaks = logs.filter(l => /eyJ[A-Za-z0-9-_]+\.eyJ/.test(l))
    expect(tokenLeaks).toHaveLength(0)
  })
})
