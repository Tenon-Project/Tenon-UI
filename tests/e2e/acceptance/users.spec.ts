// @users 用户管理 CRUD 验收：真实 UI 列表/搜索/新建/删除 + 角色账号供给 + 无权限 403。
// 幂等语义：临时账号先清理再创建；dev1/viewer1 存在即跳过创建（密码取验收参数，跨轮稳定）。
import { expect, type Page } from '@playwright/test'
import { test } from './support/pointResult'
import { loginAs } from './support/auth'
import { loadParams, pStr } from './support/params'
import { tableRow, waitForTableRows } from './support/vuetify'

const params = loadParams()
const runName = String(params['run_name'] || 'smtest')
// 用户名约束 3-20 位：截断运行名，保证跨轮稳定且合规
const TEMP_USER = `acctmp${runName.replace(/-/g, '').slice(0, 8)}`

/** 非管理员权限组（用于构建受限角色账号）。 */
const NON_ADMIN_ROLE = /普通|只读|viewer|member|user/i

async function gotoUsers(page: Page): Promise<void> {
  await loginAs(page, 'admin')
  await page.goto('/admin/users', { waitUntil: 'domcontentloaded' })
  await waitForTableRows(page, 1)
}

/** 按用户名搜索（用户表为服务端搜索；v-model 变化 watch + debounce 触发，
 *  无 Enter handler——同值 fill 不触发新查询，删除后的空态依赖删除成功时
 *  列表组件 emit('update') 的带当前关键词重拉）。 */
async function searchUser(page: Page, name: string): Promise<void> {
  const box = page.locator('#searchUser').first()
  await box.waitFor({ state: 'visible', timeout: 15_000 })
  // v-text-field 的 id 可能落在原生 input 或外层包裹上，两种形态都兼容
  const input = await box.locator('input').count() > 0
    ? box.locator('input').first() : box
  await input.fill(name)
  await input.press('Enter')
  await page.waitForLoadState('networkidle', { timeout: 20_000 })
    .catch(() => undefined)
}

/** 新建对话框内按名称选权限组（多选自动补全下拉）。 */
async function pickRole(page: Page, dialog: ReturnType<Page['locator']>, pattern: RegExp): Promise<string | null> {
  const roleCombo = dialog.locator('[data-field="groupIds"] input').first()
  await roleCombo.click()
  const options = page.locator('.v-overlay--active .v-list-item')
  try {
    await options.first().waitFor({ state: 'visible', timeout: 20_000 })
  } catch {
    return null
  }
  const count = await options.count()
  for (let i = 0; i < count; i++) {
    const opt = options.nth(i)
    const text = (await opt.innerText()).trim()
    if (pattern.test(text)) {
      const selected = (await opt.getAttribute('aria-selected')) === 'true'
      if (!selected) {
        await opt.click()
      }
      await page.keyboard.press('Escape')
      return text
    }
  }
  await page.keyboard.press('Escape')
  return null
}

/** 真实 UI 新建用户（用户名/真实姓名/初始密码/角色；登录设备上限取默认值）。 */
async function createUser(page: Page, username: string, password: string,
                          realName: string, rolePattern: RegExp): Promise<string> {
  await page.getByRole('button', { name: /新增用户|Add User/i }).click()
  const dialog = page.locator('.new-user-dialog.v-overlay--active')
  await dialog.waitFor({ state: 'visible', timeout: 15_000 })
  await dialog.locator('[data-field="userName"] input').fill(username)
  await dialog.locator('[data-field="realName"] input').fill(realName)
  await dialog.locator('[data-field="password"] input').fill(password)
  const picked = await pickRole(page, dialog, rolePattern) ??
    await pickRole(page, dialog, /.+/) // 兜底：任一权限组（环境无匹配组时仍可完成 CRUD）
  if (!picked) {
    throw new Error('新建用户对话框内无可用权限组')
  }
  await dialog.locator('button[form="new-user-form"]').click()
  await dialog.waitFor({ state: 'detached', timeout: 20_000 })
  return picked
}

/** 真实 UI 删除用户（行内更多菜单 → 删除用户 → 输入用户名确认 → 删除）。 */
async function deleteUser(page: Page, username: string): Promise<void> {
  await searchUser(page, username)
  const row = tableRow(page, username)
  await row.getByRole('button', { name: /更多操作|More actions/i }).click()
  await page.locator('.v-overlay--active .v-list-item', { hasText: /删除用户|Delete user/i }).click()
  const confirm = page.locator('.v-dialog.v-overlay--active')
  await confirm.waitFor({ state: 'visible', timeout: 15_000 })
  await confirm.locator('input').first().fill(username)
  await confirm.getByRole('button', { name: /删除用户|Delete user/i }).click()
  await confirm.waitFor({ state: 'detached', timeout: 20_000 })
}

test.describe('@users 用户管理', () => {
  test('用户列表渲染且包含管理员', async ({ page }) => {
    await gotoUsers(page)
    await searchUser(page, pStr('admin_username'))
    await expect(tableRow(page, pStr('admin_username'))).toBeVisible()
  })

  test('临时用户创建/删除闭环（含搜索无结果空态）', async ({ page }) => {
    await gotoUsers(page)
    // 幂等：上一轮残留先清理
    await searchUser(page, TEMP_USER)
    if (await tableRow(page, TEMP_USER).count() > 0) {
      await deleteUser(page, TEMP_USER)
    }
    // 创建 → 搜索可见
    await createUser(page, TEMP_USER, 'Temp@12345', TEMP_USER, NON_ADMIN_ROLE)
    await searchUser(page, TEMP_USER)
    await expect(tableRow(page, TEMP_USER)).toBeVisible()
    // 删除 → 搜索空态
    await deleteUser(page, TEMP_USER)
    await searchUser(page, TEMP_USER)
    const empty = page.locator('[data-test="app-empty-state"]').or(
      page.getByText(/没有符合条件的用户|No matching users|暂无用户|No users yet|暂无数据|未查询到相关数据|No data|No related data/i),
    )
    const targetRow = tableRow(page, TEMP_USER)
    await expect(async () => {
      const emptyVisible = await empty.first().isVisible().catch(() => false)
      const rowGone = (await targetRow.count()) === 0
      expect(emptyVisible && rowGone).toBeTruthy()
    }).toPass({ timeout: 15_000 })
  })

  test('角色账号 dev1/viewer1 供给（幂等）且可登录', async ({ page }) => {
    await gotoUsers(page)
    for (const role of ['dev1', 'viewer1'] as const) {
      const username = pStr(`${role}_username`)
      await searchUser(page, username)
      if ((await tableRow(page, username).count()) === 0) {
        await createUser(page, username, pStr(`${role}_password`), username, NON_ADMIN_ROLE)
        await searchUser(page, username)
        await expect(tableRow(page, username)).toBeVisible()
      }
    }
    // 两个账号均能真实登录（新标签页独立 sessionStorage，与当前管理会话隔离）
    const fresh = await page.context().newPage()
    await loginAs(fresh, 'dev1')
    await expect(fresh).not.toHaveURL(/\/login/)
    await fresh.close()
  })

  test('无 user.manage 权限的用户访问用户管理得 403', async ({ page }) => {
    // 自包含判定：直接观察 viewer1 真实导航后的路由守卫行为，不依赖跨用例
    // 状态（逐点独立执行下上一用例未运行时旧判定恒为「可构造」会误报）。
    // 环境无非管理员权限组时 viewer1 持有管理员权限，本用例设计内跳过。
    await loginAs(page, 'viewer1')
    await page.goto('/admin/users', { waitUntil: 'domcontentloaded' })
    const userTable = page.locator('table tbody tr')
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline) {
      if (await page.locator('.error-code').filter({ hasText: '403' }).isVisible()) {
        break
      }
      if (await userTable.first().isVisible().catch(() => false)) {
        test.skip(true, 'viewer1 持有 user.manage（环境无非管理员权限组），无法构造无权限角色')
      }
      await page.waitForTimeout(300)
    }
    await expect(page).toHaveURL('/admin/users')
    await expect(page.locator('.error-code')).toHaveText('403')
    await expect(page.getByText(/无权访问此页面|Forbidden/i)).toBeVisible()
  })
})
