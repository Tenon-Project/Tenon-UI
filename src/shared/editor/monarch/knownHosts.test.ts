import { describe, expect, it } from 'vitest'
import { validateKnownHosts } from '@/shared/editor/monarch/knownHosts'

const VALID_ED25519 = 'AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl'

describe('validateKnownHosts', () => {
  it('接受合法的三段结构与 443 端口写法', () => {
    const text = `git.example.com ${'ssh-ed25519'} ${VALID_ED25519}`
    expect(validateKnownHosts(text)).toEqual([])
    expect(validateKnownHosts(`[git.example.com]:443 ssh-ed25519 ${VALID_ED25519}`)).toEqual([])
  })

  it('接受多主机、标记前缀与注释空行', () => {
    const text = [
      '# 注释行忽略',
      '',
      `git.example.com,10.0.0.1 ssh-ed25519 ${VALID_ED25519}`,
      `@cert-authority *.example.com ssh-rsa ${VALID_ED25519}`,
      `@revoked git.bad.com ssh-ed25519 ${VALID_ED25519}`,
    ].join('\n')
    expect(validateKnownHosts(text)).toEqual([])
  })

  it('字段数量不足时报错', () => {
    const diagnostics = validateKnownHosts('git.example.com ssh-ed25519')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].severity).toBe('error')
    expect(diagnostics[0].message).toContain('三段')
  })

  it('字段数量过多时报错', () => {
    const diagnostics = validateKnownHosts(`git.example.com ssh-ed25519 ${VALID_ED25519} extra`)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].message).toContain('只允许三段')
  })

  it('拒绝不支持的密钥类型', () => {
    const diagnostics = validateKnownHosts(`git.example.com ssh-magic ${VALID_ED25519}`)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].message).toContain('不支持的密钥类型')
  })

  it('拒绝非 Base64 的公钥体', () => {
    const diagnostics = validateKnownHosts('git.example.com ssh-ed25519 not_base64!!')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].message).toContain('Base64')
  })

  it('空文本与纯注释返回无诊断', () => {
    expect(validateKnownHosts('')).toEqual([])
    expect(validateKnownHosts('# only comment\n\n')).toEqual([])
  })

  it('诊断行号与实际行对应', () => {
    const text = ['# header', `git.ok.com ssh-ed25519 ${VALID_ED25519}`, 'broken line'].join('\n')
    const diagnostics = validateKnownHosts(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].startLineNumber).toBe(3)
  })
})
