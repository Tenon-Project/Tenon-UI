import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { apiData } from './support/auth'

const TEST_RSA_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxl+yytOoOHP1E3OFi5+j
jqX/fBuqTYOaxDnHbv8GW+Yw8GnUX2Dk1s6kDqj4uoDr2CJ7cdtca1rEgTanOeFl
p4l0wo2WqD97Wnd4pwubOTwof5hqGi+hq9+GvNj/P79rMlXarlXHnx5j+DTCIo3i
yZcT0IGpDodfAeM0ff+FKJqGIQwSaFQ8Z5z3zcsgTHUPmMagLVKyojazXAbLlwCz
B8VE6Hu5/kpuGsGDt4I6PVMzSu5jiXWegGAIBAZ8zYU5441JMVtUNZGrwNE845eg
e69wXHg7ngZ68ut0llNi+9SW6RS0dLYr333c0xZj6wuQpjA2lawiC7AIjMHt4909
jQIDAQAB
-----END PUBLIC KEY-----`

async function setupAnonymousLoginRoutes(
  page: Page,
  options: { withLoginMethods?: boolean; siteName?: string } = {},
) {
  await page.route('**/*', route => {
    const pathname = new URL(route.request().url()).pathname
    if (!pathname.startsWith('/api/')) return route.continue()
    return route.fulfill(apiData({}))
  })
  await page.route('**/api/install/status**', route => route.fulfill(apiData({ installed: true })))
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiData({
    init: true,
    installed: true,
    webSite_name: options.siteName || 'Tenon',
    forceTwoFactorBind: false,
    email_configured: true,
  })))
  await page.route('**/api/auth/public-key**', route => route.fulfill(apiData({ public_key: TEST_RSA_PUBLIC_KEY })))
  await page.route('**/api/oauth2/login-methods**', route => route.fulfill(apiData(
    options.withLoginMethods
      ? [
          {
            id: 'github',
            provider: 'github',
            name: 'GitHub',
            icon: 'mdi-github',
            action: 'redirect',
            url: '/api/oauth2/authorize/github',
            enabled: true,
            configured: true,
            available: true,
          },
        ]
      : [],
  )))
  await page.route('**/api/plugins/login-methods**', route => route.fulfill(apiData([])))
}

async function dismissSnackbarIfVisible(page: Page) {
  const closeBtn = page.locator('.v-snackbar button').first()
  if (await closeBtn.isVisible().catch(() => false)) {
    await closeBtn.click()
    await expect(page.locator('.v-snackbar__content')).toBeHidden()
  }
}

test('登录页与找回密码页在双栏认证工作台下覆盖桌面/移动、深浅色、正居中、键盘操作、校验、验证码与2FA', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))

  const screenshotDir = process.env.LOGIN_SCREENSHOT_DIR || ''

  await setupAnonymousLoginRoutes(page, { withLoginMethods: true })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/login')

  // 通过真实语言菜单切换到简体中文并确保浅色主题
  const langBtn = page.locator('[data-test="language-toggle-button"]')
  await expect(langBtn).toBeVisible()
  await langBtn.click()
  await expect(page.locator('[data-test="language-toggle-list"]')).toBeVisible()
  await page.locator('[data-test="language-toggle-list"] .v-list-item').first().click()

  // 全局蓝色顶栏在登录页隐藏，展示双栏蓝绿 Hero 与右上角工具切换
  await expect(page.locator('.app-header')).toHaveCount(0)
  await expect(page.locator('[data-test="auth-topbar"]')).toBeVisible()
  await expect(page.locator('.metric-card')).toHaveCount(3)
  await expect(page.locator('#login-account')).toBeVisible()
  await expect(page.locator('#login-password')).toBeVisible()
  await expect(page.locator('.login-method-button')).toHaveCount(1)

  const submitGeometry = await page.locator('.login-submit').evaluate((el) => {
    const styles = window.getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    return {
      borderRadius: styles.borderRadius,
      height: rect.height,
    }
  })
  expect(submitGeometry.borderRadius).toBe('8px')
  expect(submitGeometry.height).toBeGreaterThanOrEqual(44)

  const lightCanvasBg = await page.locator('.auth-page').evaluate((el) => window.getComputedStyle(el).backgroundColor)
  const shellCenterDiff = await page.locator('.auth-shell').evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const topSpace = rect.top
    const bottomSpace = window.innerHeight - rect.bottom
    return Math.abs(topSpace - bottomSpace)
  })
  expect(shellCenterDiff).toBeLessThanOrEqual(8)
  if (screenshotDir) {
    await page.screenshot({ path: join(screenshotDir, 'login-desktop-light.png'), fullPage: true })
  }

  // 字段级空值校验与键盘操作
  await page.locator('.login-submit').click()
  await expect(page.locator('.v-messages__message').first()).toBeVisible()
  await dismissSnackbarIfVisible(page)

  // 键盘输入账号与密码并回车提交
  await page.locator('#login-account').focus()
  await page.keyboard.type('admin')
  await page.keyboard.press('Tab')
  await page.keyboard.type('demo-password')

  let loginAttempt = 0
  await page.route('**/api/auth/login**', route => {
    loginAttempt += 1
    if (loginAttempt === 1) {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 0,
          code: 'AUTH_FAILED',
          message: { key: 'api.auth.invalidCredentials', fallback: '用户名或密码错误' },
        }),
      })
    }
    if (loginAttempt === 2) {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 0,
          code: 'CAPTCHA_REQUIRED',
          requireCaptcha: true,
          captcha: {
            required: true,
            id: 'image-captcha',
            type: 'image',
            name: '图形验证码',
            challenge_id: 'c-1',
            image: 'data:image/svg+xml;utf8,' + encodeURIComponent(
              '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="48"><rect width="160" height="48" fill="#f8fafc"/><text x="28" y="32" font-family="monospace" font-size="22" font-weight="bold" fill="#1867c0">S8K2M</text></svg>',
            ),
          },
        }),
      })
    }
    return route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 0,
        require2FA: true,
        twoFactor: {
          bound: true,
          methods: [{ id: 'totp', name: 'TOTP' }],
          available_methods: [{ id: 'totp', name: 'TOTP' }],
          preferred_method: 'totp',
        },
      }),
    })
  })

  // 先验证表单内错误提示条的紧凑高度与图标/文字/关闭按钮垂直居中对齐
  await page.keyboard.press('Enter')
  const loginAlert = page.locator('[data-test="login-alert"]')
  await expect(loginAlert).toBeVisible()
  await dismissSnackbarIfVisible(page)
  const alertAlignment = await loginAlert.evaluate((el) => {
    const alertRect = el.getBoundingClientRect()
    const prependRect = el.querySelector('.v-alert__prepend')?.getBoundingClientRect()
    const contentRect = el.querySelector('.v-alert__content')?.getBoundingClientRect()
    const closeRect = el.querySelector('.v-alert__close')?.getBoundingClientRect()
    const mid = (r?: DOMRect) => (r ? r.top + r.height / 2 : 0)
    return {
      height: alertRect.height,
      prependContentDiff: Math.abs(mid(prependRect) - mid(contentRect)),
      closeContentDiff: Math.abs(mid(closeRect) - mid(contentRect)),
    }
  })
  expect(alertAlignment.height).toBeLessThanOrEqual(48)
  expect(alertAlignment.prependContentDiff).toBeLessThanOrEqual(3)
  expect(alertAlignment.closeContentDiff).toBeLessThanOrEqual(3)
  if (screenshotDir) {
    await page.screenshot({ path: join(screenshotDir, 'login-alert-light.png'), fullPage: true })
  }

  // 再次提交触发图片验证码
  await page.locator('.login-submit').click()
  await expect(page.locator('.captcha-panel')).toBeVisible()
  await expect(page.locator('.captcha-image-button img')).toBeVisible()
  await dismissSnackbarIfVisible(page)
  if (screenshotDir) {
    await page.screenshot({ path: join(screenshotDir, 'login-captcha-light.png'), fullPage: true })
  }

  // 填写验证码再次提交，触发 2FA 步骤面板
  await page.locator('.captcha-answer input').fill('S8K2M')
  await page.locator('.login-submit').click()
  await expect(page.locator('.two-factor-panel')).toBeVisible()
  await expect(page.locator('[data-test="two-factor-account"]')).toHaveText('admin')
  await dismissSnackbarIfVisible(page)

  // 切换到深色模式验证主题与表面同步更新
  const themeToggle = page.locator('[data-test="auth-topbar-tools"] button').first()
  await themeToggle.click()
  await expect(page.locator('.v-application')).toHaveClass(/v-theme--dark/)
  await expect.poll(() =>
    page.locator('.auth-page').evaluate((el) => window.getComputedStyle(el).backgroundColor),
  ).not.toBe(lightCanvasBg)
  await expect.poll(() =>
    page.locator('.login-card').evaluate((el) => window.getComputedStyle(el).backgroundColor),
  ).not.toBe('rgb(255, 255, 255)')
  await page.mouse.move(16, 16)
  await page.waitForTimeout(150)
  if (screenshotDir) {
    await page.screenshot({ path: join(screenshotDir, 'login-2fa-dark.png'), fullPage: true })
  }

  // 点击更换账户回到常规登录步骤，并保留原填写的用户名
  await page.locator('[data-test="two-factor-back"]').click()
  await expect(page.locator('#login-account')).toHaveValue('admin')
  if (screenshotDir) {
    await page.screenshot({ path: join(screenshotDir, 'login-desktop-dark.png'), fullPage: true })
  }

  // 移动端视口检查：品牌标题可见、无横向溢出、菜单不遮挡
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(150)
  await expect(page.locator('.auth-brand__name')).toBeVisible()
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(mobileOverflow).toBe(false)
  if (screenshotDir) {
    await page.screenshot({ path: join(screenshotDir, 'login-mobile-dark.png'), fullPage: true })
  }

  // 切回桌面浅色，进入找回密码页验证无闪屏、品牌锚定零跳动与底部弱化模式链接
  await page.setViewportSize({ width: 1440, height: 900 })
  await themeToggle.click()
  await page.locator('.login-forgot-link').click()
  await expect(page).toHaveURL(/\/forgot-password/)
  await expect(page.locator('[data-test="system-loading-page"]')).toHaveCount(0)
  await expect(page.locator('.app-header')).toHaveCount(0)
  await expect(page.locator('.forgot-password__shell')).toBeVisible()
  await expect(page.locator('[role="tablist"]')).toHaveCount(0)

  const forgotRequestCenterDiff = await page.locator('.auth-shell').evaluate((el) => {
    const rect = el.getBoundingClientRect()
    return Math.abs(rect.top - (window.innerHeight - rect.bottom))
  })
  expect(forgotRequestCenterDiff).toBeLessThanOrEqual(8)

  const forgotSubmitRadius = await page.locator('.forgot-password__submit').evaluate(
    (el) => window.getComputedStyle(el).borderRadius,
  )
  expect(forgotSubmitRadius).toBe('8px')
  if (screenshotDir) {
    await page.screenshot({ path: join(screenshotDir, 'forgot-password-request-light.png'), fullPage: true })
  }

  await page.locator('[data-test="forgot-mode-reset"]').click()
  await expect(page.locator('#forgot-username')).toBeVisible()
  await expect(page.locator('#forgot-code')).toBeVisible()
  const forgotResetCenterDiff = await page.locator('.auth-shell').evaluate((el) => {
    const rect = el.getBoundingClientRect()
    return Math.abs(rect.top - (window.innerHeight - rect.bottom))
  })
  expect(forgotResetCenterDiff).toBeLessThanOrEqual(8)
  if (screenshotDir) {
    await page.screenshot({ path: join(screenshotDir, 'forgot-password-reset-light.png'), fullPage: true })
  }

  // 移动端找回密码页无横向溢出
  await page.setViewportSize({ width: 390, height: 844 })
  const forgotMobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(forgotMobileOverflow).toBe(false)

  expect(pageErrors).toEqual([])
})

test('无第三方登录方式且卡片存在剩余高度时，错误提示条不得被 flex 纵向拉伸', async ({ page }) => {
  await setupAnonymousLoginRoutes(page, { withLoginMethods: false })
  await page.route('**/api/auth/login**', route => route.fulfill({
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({
      status: 0,
      code: 'AUTH_FAILED',
      message: { key: 'api.auth.invalidCredentials', fallback: '用户名或密码错误' },
    }),
  }))

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/login')
  await page.locator('#login-account').fill('admin')
  await page.locator('#login-password').fill('wrong-password')
  await page.locator('.login-submit').click()

  const loginAlert = page.locator('[data-test="login-alert"]')
  await expect(loginAlert).toBeVisible()
  const height = await loginAlert.evaluate((el) => el.getBoundingClientRect().height)
  expect(height).toBeLessThanOrEqual(48)
})
