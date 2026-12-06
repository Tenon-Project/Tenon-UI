import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('TerminalSessionReplay API contract', () => {
  it('uses the unwrapped terminal replay API response', () => {
    const component = readFileSync(resolve(process.cwd(), 'src/components/audit/TerminalSessionReplay.vue'), 'utf8')
    const api = readFileSync(resolve(process.cwd(), 'src/shared/api/audit/terminal_replay.ts'), 'utf8')

    expect(component).toContain('cmdRes.items')
    expect(component).not.toContain('cmdRes.data?.data?.items')
    expect(component).not.toContain('analysisRes.data?.data')
    expect(api).not.toContain('res.data?.data')
  })

  it('cancels analysis polling and keeps raw transport errors out of the UI', () => {
    const component = readFileSync(resolve(process.cwd(), 'src/components/audit/TerminalSessionReplay.vue'), 'utf8')

    expect(component).toContain('analysisPollToken += 1')
    expect(component).toContain('clearTimeout(analysisPollTimer)')
    expect(component).toContain("askAnswer.value = '追问失败，请稍后重试'")
    expect(component).not.toContain('追问失败: ${e.message || e}')
  })
})
