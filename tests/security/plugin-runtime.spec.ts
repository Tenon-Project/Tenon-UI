import { test, expect } from '@playwright/test'

test.describe('Plugin runtime security', () => {
  test('plugin page requires authentication', async ({ page }) => {
    await page.goto('/plugins/test-plugin')
    await expect(page).toHaveURL(/login/)
  })
})
