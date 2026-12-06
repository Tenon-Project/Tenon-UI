import { expect, type Page } from '@playwright/test'

export const TEST_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxl+yytOoOHP1E3OFi5+j
jqX/fBuqTYOaxDnHbv8GW+Yw8GnUX2Dk1s6kDqj4uoDr2CJ7cdtca1rEgTanOeFl
p4l0wo2WqD97Wnd4pwubOTwof5hqGi+hq9+GvNj/P79rMlXarlXHnx5j+DTCIo3i
yZcT0IGpDodfAeM0ff+FKJqGIQwSaFQ8Z5z3zcsgTHUPmMagLVKyojazXAbLlwCz
B8VE6Hu5/kpuGsGDt4I6PVMzSu5jiXWegGAIBAZ8zYU5441JMVtUNZGrwNE845eg
e69wXHg7ngZ68ut0llNi+9SW6RS0dLYr333c0xZj6wuQpjA2lawiC7AIjMHt4909
jQIDAQAB
-----END PUBLIC KEY-----`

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
 * 用例通过可见登录表单提交用户名与密码；应用负责 RSA 加密、token 写入、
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
  await page.route('**/api/auth/public-key**', route => route.fulfill(apiData({ public_key: TEST_PUBLIC_KEY })))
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
