/**
 * 节点远程安装（node.control.install）本地化 key 完整性测试。
 *
 * 确保所有 locale 文件（zh-CN / zh-TW / en / ja）的 node.control.install 块与
 * node.control.tabs.install 至少包含与 zh-CN 相同的叶子 key，
 * 避免新功能只补了部分语言导致切换语言时回退/missingWarn。
 */
import { describe, expect, it } from 'vitest'

import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'
import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LOCALES: Record<string, any> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  en,
  ja,
}

/**
 * 递归收集对象下指定前缀路径的所有叶子 key（值为字符串）。
 */
function collectLeafKeys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object') return []
  if (typeof obj === 'string') return [prefix]
  const keys: string[] = []
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (v !== null && typeof v === 'object') {
      keys.push(...collectLeafKeys(v, path))
    } else {
      keys.push(path)
    }
  }
  return keys
}

describe('node.control.install 本地化完整性', () => {
  // 取 zh-CN 作为基准
  const baseKeys = new Set(collectLeafKeys(zhCN.node.control.install))

  it('zh-CN 基准包含远程安装相关 key', () => {
    expect(baseKeys.has('title')).toBe(true)
    expect(baseKeys.has('actions.install')).toBe(true)
    expect(baseKeys.has('actions.reinstall')).toBe(true)
    expect(baseKeys.has('status.pending')).toBe(true)
    expect(baseKeys.has('status.waiting_online')).toBe(true)
    expect(baseKeys.has('status.waiting_sudo_password')).toBe(true)
    expect(baseKeys.has('validation.hostRequired')).toBe(true)
    expect(baseKeys.has('wizard.autoInstall')).toBe(true)
    expect(baseKeys.has('wizard.waitingOnline')).toBe(true)
    expect(baseKeys.has('wizard.sudoPromptTitle')).toBe(true)
    expect(baseKeys.has('wizard.sudoPasswordContinue')).toBe(true)
    expect(baseKeys.has('wizard.steps.progress')).toBe(true)
    expect(baseKeys.has('messages.loadFailed')).toBe(true)
    expect(baseKeys.size).toBeGreaterThan(50)
  })

  for (const [locale, messages] of Object.entries(LOCALES)) {
    it(`${locale} 包含与 zh-CN 相同的 node.control.install 叶子 key`, () => {
      const installBlock = messages?.node?.control?.install
      expect(installBlock, `${locale} 缺少 node.control.install 块`).toBeDefined()
      const localeKeys = new Set(collectLeafKeys(installBlock))
      const missing = [...baseKeys].filter((k) => !localeKeys.has(k))
      expect(missing, `${locale} 缺失 node.control.install key: ${missing.join(', ')}`).toEqual([])
    })
  }

  it('所有 locale 包含 node.control.tabs.install', () => {
    for (const [locale, messages] of Object.entries(LOCALES)) {
      const tabInstall = messages?.node?.control?.tabs?.install
      expect(tabInstall, `${locale} 缺少 node.control.tabs.install`).toBeTruthy()
      expect(typeof tabInstall).toBe('string')
    }
  })
})
