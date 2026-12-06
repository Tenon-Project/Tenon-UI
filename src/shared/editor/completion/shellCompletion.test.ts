import { describe, expect, it } from 'vitest'
import { buildCommandCompletions, buildShellCompletions } from '@/shared/editor/completion/shellCompletion'

describe('buildCommandCompletions', () => {
  it('POSIX shell 提供 shell 命令与关键字', () => {
    const candidates = buildCommandCompletions('shell')
    const labels = candidates.map((item) => item.label)
    expect(labels).toContain('ls')
    expect(labels).toContain('systemctl')
    expect(labels).toContain('if')
    // 不应混入 Windows 专属命令
    expect(labels).not.toContain('Get-ChildItem')
    expect(labels).not.toContain('tasklist')
  })

  it('CMD 提供批处理命令与关键字', () => {
    const candidates = buildCommandCompletions('bat')
    const labels = candidates.map((item) => item.label)
    expect(labels).toContain('dir')
    expect(labels).toContain('tasklist')
    expect(labels).toContain('setlocal')
    // 不应混入 POSIX 专属命令
    expect(labels).not.toContain('ls')
    expect(labels).not.toContain('Get-ChildItem')
  })

  it('PowerShell 提供 PowerShell 命令与参数', () => {
    const candidates = buildCommandCompletions('powershell')
    const labels = candidates.map((item) => item.label)
    expect(labels).toContain('Get-ChildItem')
    expect(labels).toContain('Get-Service')
    expect(labels).toContain('-Force')
    expect(labels).not.toContain('ls')
    expect(labels).not.toContain('dir')
  })

  it('三种语言都支持 ${param} 模板占位符补全', () => {
    for (const language of ['shell', 'bat', 'powershell'] as const) {
      const candidates = buildCommandCompletions(language, ['group', 'base_path'])
      const variables = candidates.filter((item) => item.kind === 'variable').map((item) => item.label)
      expect(variables, `${language} 缺少模板参数补全`).toEqual(['${group}', '${base_path}'])
    }
  })

  it('忽略空白模板参数名', () => {
    const candidates = buildCommandCompletions('shell', ['', '   ', 'ok'])
    const variables = candidates.filter((item) => item.kind === 'variable')
    expect(variables).toHaveLength(1)
    expect(variables[0].label).toBe('${ok}')
  })

  it('buildShellCompletions 等价于 shell 分派', () => {
    expect(buildShellCompletions(['x'])).toEqual(buildCommandCompletions('shell', ['x']))
  })
})
