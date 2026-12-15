// 真实浏览器登录：走登录页表单 + 2FA 双因子面板（不绕过 UI）。
// 凭据一律来自验收参数桥；admin 若已绑定 2FA 则自动取 TOTP 码。
// 登录页 2FA 面板为 .two-factor-panel（Vuetify v-otp-input 分段框，6 位）；
// 高危操作的「操作验证」对话框与登录页共用同一分段框组件。
import { type Locator, type Page } from '@playwright/test'
import { loadParams, pStr } from './params'
import { totp } from './totp'

export type AcceptanceRole = 'admin' | 'dev1' | 'viewer1'

interface RoleCred {
  username: string
  password: string
  /** 该角色是否可能已绑定 2FA（admin 默认探测） */
  probeTotp: boolean
}

function credFor(role: AcceptanceRole): RoleCred {
  const userKey = role === 'admin' ? 'admin_username' : `${role}_username`
  const passKey = role === 'admin' ? 'admin_password' : `${role}_password`
  return {
    username: pStr(userKey),
    password: pStr(passKey),
    probeTotp: role === 'admin',
  }
}

/** 当前 2FA 码（无绑定种子时返回 null）。 */
function totpCodeOrNull(): string | null {
  const secret = loadParams()['totp_secret']
  return typeof secret === 'string' && secret ? totp(secret) : null
}

/** 登录页主提交按钮（普通登录文案「登录」，2FA 阶段文案切换为「验证」）。 */
function submitButton(page: Page) {
  return page.locator('.login-submit').first()
}

/**
 * 等待登录提交的终态：离开 /login（直接成功）或 2FA 面板出现。
 * 统一 deadline 轮询两种终态——高负载下登录 POST 实测可超 60s，固定探测
 * 窗口过短会把「面板出现得晚/登录慢」误判成失败，使后续等待落空。
 */
async function waitForLoginOutcome(
  page: Page, otpField: Locator, ms = 120_000,
): Promise<'done' | 'otp'> {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (!page.url().includes('/login')) return 'done'
    if (await otpField.isVisible().catch(() => false)) return 'otp'
    await page.waitForTimeout(500)
  }
  throw new Error(`登录未在 ${ms / 1000}s 内完成（仍停留 /login 且无 2FA 面板）`)
}

/**
 * 在真实登录页完成登录。
 * - 未绑定 2FA：提交后直接跳离 /login；
 * - 已绑定 2FA：登录页切 .two-factor-panel 双因子面板，
 *   按分段框真实键入 TOTP 码后再次点击提交（文案已变为「验证」）。
 * 高负载（宿主 load 30+）下登录 POST 实测可超 60s，两个终态等待
 * 窗口统一放宽到 120s；点的总预算由套件 timeout_ms 兜底。
 */
export async function loginAs(page: Page, role: AcceptanceRole): Promise<void> {
  const cred = credFor(role)
  await page.goto('/login', { waitUntil: 'domcontentloaded' })
  await page.getByPlaceholder(/用户名|Enter username/i).first().fill(cred.username)
  await page.getByPlaceholder(/密码|Enter password/i).first().fill(cred.password)
  await submitButton(page).click()

  const otpField = page.locator('.two-factor-panel .v-otp-input__field').first()
  const outcome = cred.probeTotp
    ? await waitForLoginOutcome(page, otpField)
    : await page.waitForURL((u) => !String(u).includes('/login'), { timeout: 120_000 })
        .then(() => 'done' as const)
  if (outcome !== 'otp') return
  const code = totpCodeOrNull()
  if (!code) {
    throw new Error('面板要求 2FA 但验收参数缺 totp_secret（先执行 acceptance discover）')
  }
  await otpField.click()
  // 分段框 maxlength=1：整段 fill 会被截断，真实键入 + 组件按段自动前进
  await page.keyboard.type(code, { delay: 60 })
  await submitButton(page).click()
  await page.waitForURL((u) => !String(u).includes('/login'), { timeout: 120_000 })
}

/** 登出（用户菜单 → 退出登录）。 */
export async function logout(page: Page): Promise<void> {
  await page.getByRole('button', { name: /退出|登出|logout/i }).first().click()
  await page.waitForURL((u) => String(u).includes('/login'), { timeout: 15_000 })
}
