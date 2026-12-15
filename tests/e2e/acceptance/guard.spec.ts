// @guard 确认中心（guard）验收：审批与确认页渲染、tab 完整性、设置页可达；
// 预授权深流：API 发放（MEDIUM 风险在任一预设下均可发放）→ 预授权 tab UI
// 深读 → UI 撤销 → API 复核，全程自清理；权限边界：非管理角色发放被拒。
import { expect } from '@playwright/test'
import { test } from './support/pointResult'
import { loginAs } from './support/auth'
import { pNum, pStr } from './support/params'
import { getJsonOk, deleteJsonOk, postJsonOk, postRaw } from './support/api'

// 深流用操作类型：node.system.manage（base_risk HIGH）取 MEDIUM(2) 发放——
// MEDIUM 在 personal/small_team/standard/strict 四预设下策略均 grantable，
// 发放成功不依赖环境预设；scope 绑定验收节点（运行期资源，非硬编码）。
// 发放必须绑定用户或自动化负责人（issue_grant 硬校验），grantee 取管理员。
// admin_user_id 是 INT 参数（参数桥里为 number），须走 pNum 而非 pStr。
const GUARD_GRANT_KIND = 'node.system.manage'
const GUARD_GRANT_MAX_RISK = 2

function grantBody(nodeUuid: string): Record<string, unknown> {
  return {
    kind_id: GUARD_GRANT_KIND,
    scope: { kind: 'node', id: nodeUuid },
    max_risk: GUARD_GRANT_MAX_RISK,
    lifetime: 'once',
    grantee_user_id: pNum('admin_user_id'),
  }
}

test.describe('@guard 确认中心', () => {
  test('审批与确认页渲染：标题、关键 tab 与列表/空态', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/guard', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText(/审批与确认|Approvals/i).first()).toBeVisible()
    // 只断言预设无关 tab：默认 personal 预设下团队 tab（我的待办/我发起的/
    // 已处理/待复核）按设计隐藏（无团队审批流），断言它们会误判产品行为
    await expect(page.getByRole('tab', { name: /确认记录|Confirmations/i })).toBeVisible()
    await expect(page.getByRole('tab', { name: /预授权|Standing grants/i })).toBeVisible()
    // 列表区二选一：有数据行 或 明确的空态文案（不允许空白屏）
    const main = page.locator('.v-main').first()
    const empty = main.getByText(
      /暂无审批记录|暂无确认记录|暂无预授权|No approval records|No confirmation records|No standing grants/i,
    )
    const rows = main.locator('table tbody tr')
    await expect(async () => {
      const emptyVisible = await empty.first().isVisible().catch(() => false)
      expect(emptyVisible || (await rows.count()) > 0).toBeTruthy()
    }).toPass({ timeout: 15_000 })
  })

  test('审批与确认设置页对管理员可达（非 403/404）', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/guard/settings', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 30_000 })
      .catch(() => undefined)
    await expect(page).not.toHaveURL(/\/error\//)
    await expect(page.locator('.v-application')).toBeVisible()
  })

  test('预授权发放与撤销深流（API 发放 → UI 核验 → UI 撤销 → API 复核）', async ({ page }) => {
    const nodeUuid = pStr('node_cpu_uuid')
    await loginAs(page, 'admin')

    // 发放（MEDIUM 风险，scope 绑定验收节点）
    const issued = await postJsonOk(page, 'POST', '/api/guard/grants', grantBody(nodeUuid))
    const grantId = String((issued['data'] as Record<string, unknown>)['id'] ?? '')
    expect(grantId, `预授权发放应返回 id：${JSON.stringify(issued)}`).toMatch(/^[0-9a-f-]{36}$/)

    try {
      // UI 深读：确认中心「预授权」tab 出现新授权（scope 文案 node:<uuid>）
      await page.goto('/guard', { waitUntil: 'domcontentloaded' })
      await page.getByRole('tab', { name: /预授权|Standing grants/i }).click()
      const scopeText = `node:${nodeUuid}`
      const row = page.locator('tr', { hasText: scopeText }).first()
      await expect(row).toBeVisible({ timeout: 30_000 })

      // UI 撤销：行内「撤销」按钮（无二次确认对话框，直触即撤）
      await row.getByRole('button', { name: /撤销|Revoke/i }).click()
      await expect(row).toBeHidden({ timeout: 30_000 })
    } finally {
      // 兜底清理：无论 UI 撤销成功与否，API 幂等撤销本授权
      await deleteJsonOk(page, '/api/guard/grants', { grant_id: grantId })
    }

    // API 复核：撤销后的授权不再出现在列表（列表只含未撤销）
    const listed = await getJsonOk(page, '/api/guard/grants')
    const items = ((listed['data'] as Record<string, unknown>)['items'] ?? []) as Array<Record<string, unknown>>
    expect(items.some((item) => String(item['id']) === grantId),
      '撤销后的预授权不应再出现在列表').toBe(false)
  })

  test('预授权发放权限边界（非管理员角色被拒 403）', async ({ page }) => {
    const nodeUuid = pStr('node_cpu_uuid')
    // dev1 新标签页登录（账号由宿主 users 阶段供给；缺失时跳过）
    const fresh = await page.context().newPage()
    const loginOk = await loginAs(fresh, 'dev1')
      .then(() => true)
      .catch(() => false)
    if (!loginOk) {
      await fresh.close()
      test.skip(true, 'dev1 账号缺失：先运行 users 测试点供给角色账号')
      return
    }
    const res = await postRaw(fresh, '/api/guard/grants', grantBody(nodeUuid))
    expect(res.status(), '非管理角色发放预授权应被拒绝（期望 403）').toBe(403)
    await fresh.close()
  })
})
