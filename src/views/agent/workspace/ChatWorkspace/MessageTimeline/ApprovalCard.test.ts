import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SOURCE = resolve(__dirname, './ApprovalCard.vue')

describe('agent approval card', () => {
  it('renders display metadata and hides empty parameter blocks', () => {
    const source = readFileSync(SOURCE, 'utf-8')

    expect(source).toContain('{{ displayTitle }}')
    expect(source).toContain('displayTarget')
    expect(source).toContain('displayDetail')
    expect(source).toContain('v-if="hasArgs"')
    // 参数展开入口文案已本地化，断言引用的 i18n key。
    expect(source).toContain("t('agent.workspace.approval.viewArgs')")
  })
})
