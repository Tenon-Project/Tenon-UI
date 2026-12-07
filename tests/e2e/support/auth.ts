import { expect, type Page } from '@playwright/test'

export const TEST_PUBLIC_KEY = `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`

export const TEST_PUBLIC_KEY_BUNDLE = {
  algorithm: 'ML-KEM-1024+HKDF-SHA384+AES-256-GCM',
  envelope_version: 'pqc1',
  key_id: 'kem_e2e_test_key',
  public_key: TEST_PUBLIC_KEY,
  expires_at: 4102444800,
}

export interface E2EUser {
  id: number
  userName: string
  realName: string
  email: string
  permissions: string[]
  enable2FA?: boolean
  isNewUser?: boolean
  roleId?: number | string | null
  roleIds?: Array<number | string>
  roleName?: string | null
}

interface LoginThroughUiOptions {
  user: E2EUser
  redirectTo?: string
  password?: string
}

export const apiJson = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
})

export const apiData = (data: unknown) => apiJson({ status: 1, data })

/**
 * 建立一个真实的浏览器登录会话。
 *
 * 用例通过可见登录表单提交用户名与密码；应用负责 ML-KEM-1024 加密、token 写入、
 * 用户资料刷新和 redirect 导航。这里不直接读写任何浏览器存储。
 */
export async function loginThroughUi(
  page: Page,
  { user, redirectTo = '/', password = 'password-for-browser-test' }: LoginThroughUiOptions,
): Promise<void> {
  const accessToken = `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJlMmUtdXNlci0ke3VzZXIuaWR9In0.signature`
  const refreshToken = `eyJhbGciOiJIUzI1NiJ9.eyJ0eXAiOiJyZWZyZXNoIiwic3ViIjoiZTJlLXVzZXItJHt1c2VyLmlkfSJ9.signature`

  await page.route('**/*', route => {
    const pathname = new URL(route.request().url()).pathname
    if (!pathname.startsWith('/api/')) return route.continue()
    return route.fulfill(apiData({}))
  })
  await page.route('**/api/install/status**', route => route.fulfill(apiData({ installed: true })))
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiData({
    init: true,
    installed: true,
    webSite_name: 'Tenon',
    forceTwoFactorBind: false,
    email_configured: true,
  })))
  await page.route('**/api/auth/public-key**', route => route.fulfill(apiData(TEST_PUBLIC_KEY_BUNDLE)))
  await page.route('**/api/auth/login**', async route => {
    const payload = route.request().postDataJSON() as Record<string, unknown>
    expect(payload.username).toBe(user.userName)
    expect(payload.encrypted_password).toEqual(expect.any(String))
    expect(payload.encrypted_password).not.toBe(password)
    expect(payload).not.toHaveProperty('password')
    await route.fulfill(apiData({
      access: accessToken,
      refresh: refreshToken,
      user: {
        enable2FA: false,
        isNewUser: false,
        roleId: null,
        roleIds: [],
        roleName: null,
        ...user,
      },
    }))
  })
  await page.route('**/api/auth/status**', route => route.fulfill(apiData({
    authenticated: true,
    user_id: user.id,
  })))
  await page.route('**/api/users/me**', route => route.fulfill(apiData({
    enable2FA: false,
    isNewUser: false,
    roleId: null,
    roleIds: [],
    roleName: null,
    ...user,
  })))

  const loginUrl = `/login?redirect=${encodeURIComponent(redirectTo)}`
  await page.goto(loginUrl)
  await page.evaluate(() => window.localStorage.setItem('tenon-locale', 'zh-CN'))
  await page.reload()
  await page.locator('#login-account').fill(user.userName)
  await page.locator('#login-password').fill(password)
  await page.locator('.login-submit').click()

  await page.waitForURL(url => `${url.pathname}${url.search}${url.hash}` === redirectTo)
  await expect(page.locator('.v-application')).toBeVisible()
}
