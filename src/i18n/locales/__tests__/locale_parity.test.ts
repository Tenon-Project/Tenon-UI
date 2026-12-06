/**
 * 宿主语言包 key 完整性（以 zh-CN 为参照）。
 *
 * 参照语言是文案的权威来源：新增 key 只加 zh-CN，其它语言必须同步跟进，
 * 否则对应语言会静默回退到中文（fallbackLocale）。
 *
 * 历史缺口已于 2026-11-10 清零（起点各 934 条整段缺失），因此这里**不再保留
 * 缺口快照**：任何语言少一个 key 都会直接变红。
 *
 * 另外校验两点（缺口清零后才有意义）：
 * - 非中文语言包不得包含 CJK 文案（漏翻成中文的典型形态）
 * - 占位符集合必须一致（`{count}` 之类漏写会渲染出字面量）
 */
import { describe, expect, it } from 'vitest'

import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'

function flatten(prefix: string, value: unknown, out: Map<string, string>): void {
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      flatten(prefix ? `${prefix}.${key}` : key, item, out)
    }
    return
  }
  out.set(prefix, typeof value === 'string' ? value : String(value))
}

function messagesOf(locale: unknown): Map<string, string> {
  const out = new Map<string, string>()
  flatten('', locale, out)
  return out
}

const REFERENCE = messagesOf(zhCN)

function missingIn(locale: unknown): string[] {
  const keys = messagesOf(locale)
  return [...REFERENCE.keys()].filter((key) => !keys.has(key)).sort()
}

/** 匹配 `{name}` 形式的插值占位符。 */
function placeholdersOf(text: string): string[] {
  return [...text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((match) => match[1]).sort()
}

const LOCALES: ReadonlyArray<readonly [string, unknown]> = [
  ['zh-TW', zhTW],
  ['en', en],
  ['ja', ja],
]

describe('宿主语言包 key 完整性（参照 zh-CN）', () => {
  it.each(LOCALES)('%s 与 zh-CN 完全一致', (_name, locale) => {
    const missing = missingIn(locale)
    expect(
      missing,
      `缺少 ${missing.length} 个 key（新增功能只加 zh-CN 会落到这里）：\n${missing.join('\n')}`,
    ).toEqual([])
  })

  it.each(LOCALES)('%s 的占位符与 zh-CN 一致', (name, locale) => {
    const messages = messagesOf(locale)
    const mismatched = [...REFERENCE.entries()]
      .filter(([key]) => messages.has(key))
      .map(([key, text]) => ({
        key,
        expected: placeholdersOf(text),
        actual: placeholdersOf(messages.get(key) ?? ''),
      }))
      .filter(({ expected, actual }) => expected.join(',') !== actual.join(','))
      .map(({ key, expected, actual }) => `${key}: 期望 {${expected.join('} {')}}，实际 {${actual.join('} {')}}`)

    expect(mismatched, `${name} 占位符不一致：\n${mismatched.join('\n')}`).toEqual([])
  })

  it('en 不含未翻译的 CJK 文案', () => {
    // en 出现汉字即漏翻（整条文案里的汉字 ≥ 2 视为漏翻）。
    // ja 不适用：日文本就用汉字书写。
    // `language.*` 是语言选择器里各语言的自称（简体中文 / 繁體中文 / 日本語），必须保留原字。
    const cjkLeaks = [...messagesOf(en).entries()]
      .filter(([key]) => !key.startsWith('language.'))
      .filter(([, text]) => (text.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) ?? []).length >= 2)
      .map(([key, text]) => `${key}: ${text}`)

    expect(cjkLeaks, `en 存在未翻译文案：\n${cjkLeaks.join('\n')}`).toEqual([])
  })
})