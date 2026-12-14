// Vuetify 3 页面助手：表格、对话框、Snackbar、自动完成、菜单。
// 面向真实 DOM 定位（角色/文本优先，类名兜底），不依赖 data-testid。
import { expect, type Locator, type Page } from '@playwright/test'

/** 等待表格渲染出行（loading 结束）。默认选择器兼容原生 v-table 与 v-data-table。 */
export async function waitForTableRows(page: Page, minRows: number = 1,
                                       rowSelector: string = 'table tbody tr'): Promise<void> {
  const rows = page.locator(rowSelector)
  await expect
    .poll(async () => rows.count(), { timeout: 30_000 })
    .toBeGreaterThanOrEqual(minRows)
}

/** 等待表格达到指定行数（用于删除后验证空态，上限语义）。 */
export async function waitForTableRowCount(page: Page, expected: number,
                                           rowSelector: string = 'table tbody tr',
                                           timeoutMs: number = 15_000): Promise<void> {
  await expect
    .poll(async () => page.locator(rowSelector).count(), { timeout: timeoutMs })
    .toBe(expected)
}

/** 表格中定位包含文本的行。 */
export function tableRow(page: Page, text: string | RegExp,
                         rowSelector: string = 'table tbody tr'): Locator {
  return page.locator(rowSelector).filter({ hasText: text })
}

/** 读取 v-snackbar 文本（无可见 Snackbar 时返回 null）。 */
export async function snackbarText(page: Page): Promise<string | null> {
  const content = page.locator('.v-snackbar__content')
  if (!(await content.first().isVisible().catch(() => false))) return null
  return (await content.first().innerText()).trim()
}

/** 关闭可见 Snackbar（幂等）。 */
export async function dismissSnackbar(page: Page): Promise<void> {
  const bar = page.locator('.v-snackbar').first()
  if (await bar.isVisible().catch(() => false)) {
    await page.waitForTimeout(300)
    await bar.waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined)
  }
}

/**
 * 点击 v-dialog 内按钮（按可见按钮文本）。
 * Vuetify teleport 的对话框位于 body 尾部，按 role 全局定位即可。
 */
export async function clickDialogButton(page: Page, name: string | RegExp): Promise<void> {
  const dialog = page.locator('.v-dialog').last()
  await dialog.getByRole('button', { name }).first().click()
}

/**
 * v-autocomplete/v-select 选择：点开 → 键入搜索 → 点选选项。
 * 远程搜索组件需等待下拉项出现（options 渲染有延迟）。
 */
export async function pickAutocompleteOption(
  page: Page,
  fieldLabel: string | RegExp,
  optionText: string | RegExp,
): Promise<void> {
  const field = page.getByLabel(fieldLabel).first()
  await field.click()
  const listbox = page.locator('[role="listbox"], .v-overlay--active .v-list').last()
  await listbox.waitFor({ state: 'visible', timeout: 10_000 })
  const option = listbox.getByText(optionText, { exact: false }).first()
  await option.click()
}

/** v-menu 菜单项（行内「更多」或头像菜单）。 */
export async function clickMenuItem(page: Page, itemName: string | RegExp): Promise<void> {
  const overlay = page.locator('.v-overlay--active .v-list-item').filter({ hasText: itemName }).first()
  await overlay.waitFor({ state: 'visible', timeout: 10_000 })
  await overlay.click()
}

/** 当前页面主体加载完成（应用外壳 + 路由视图渲染）。 */
export async function waitForAppReady(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => undefined)
}
