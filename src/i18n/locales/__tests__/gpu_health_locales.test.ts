/**
 * GPU 健康与告警本地化 key 完整性测试。
 *
 * `node.control.gpu` 与 `settings.nav.gpuAlert` 必须四语齐备：缺任一语言会
 * 在切换语言时静默回退到中文，用户看到混合语言的健康面板。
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

/** 递归收集对象下所有叶子 key。 */
function collectLeafKeys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object') return []
  if (typeof obj === 'string') return [prefix]
  const keys: string[] = []
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value !== null && typeof value === 'object') {
      keys.push(...collectLeafKeys(value, path))
    } else {
      keys.push(path)
    }
  }
  return keys
}

describe('node.control.gpu 本地化完整性', () => {
  const baseKeys = new Set(collectLeafKeys(zhCN.node.control.gpu))

  it('zh-CN 基准包含健康等级、原因码与拓扑档位', () => {
    expect(baseKeys.has('title')).toBe(true)
    expect(baseKeys.has('actions.collect')).toBe(true)
    expect(baseKeys.has('levels.ok')).toBe(true)
    expect(baseKeys.has('levels.warning')).toBe(true)
    expect(baseKeys.has('levels.critical')).toBe(true)
    // unknown 必须是独立等级：它表示"无法判断"，不能与 ok 共用文案。
    expect(baseKeys.has('levels.unknown')).toBe(true)
    expect(baseKeys.has('reasons.ecc_uncorrected')).toBe(true)
    expect(baseKeys.has('reasons.nvlink_link_down')).toBe(true)
    expect(baseKeys.has('topology.tiers.nvlink')).toBe(true)
    expect(baseKeys.has('topology.tiers.system')).toBe(true)
    expect(baseKeys.has('messages.unsupported')).toBe(true)
    expect(baseKeys.size).toBeGreaterThan(30)
  })

  for (const [locale, messages] of Object.entries(LOCALES)) {
    it(`${locale} 包含与 zh-CN 相同的 node.control.gpu 叶子 key`, () => {
      const gpuBlock = messages?.node?.control?.gpu
      expect(gpuBlock, `${locale} 缺少 node.control.gpu 块`).toBeDefined()
      const localeKeys = new Set(collectLeafKeys(gpuBlock))
      const missing = [...baseKeys].filter((key) => !localeKeys.has(key))
      expect(missing, `${locale} 缺失 node.control.gpu key: ${missing.join(', ')}`).toEqual([])
    })
  }

  it('所有 locale 暴露 GPU 告警设置入口', () => {
    for (const [locale, messages] of Object.entries(LOCALES)) {
      const label = messages?.settings?.nav?.gpuAlert
      expect(label, `${locale} 缺少 settings.nav.gpuAlert`).toBeTruthy()
      expect(typeof label).toBe('string')
    }
  })

  it('所有 locale 暴露加速器显存字段', () => {
    for (const [locale, messages] of Object.entries(LOCALES)) {
      const label = messages?.node?.accelerator?.fields?.memory
      expect(label, `${locale} 缺少 node.accelerator.fields.memory`).toBeTruthy()
      expect(typeof label).toBe('string')
    }
  })
})