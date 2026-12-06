import { describe, expect, it } from 'vitest'

import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'

/**
 * 插件过载降级文案的本地化完整性。
 *
 * 后端在插件同步执行器容量耗尽时返回 HTTP 429、执行超时返回 503，并携带
 * Retry-After。前端必须能在四种语言下渲染该提示，否则会把可重试的过载
 * 显示成通用失败。
 */
const LOCALES = [
  ['zh-CN', zhCN],
  ['zh-TW', zhTW],
  ['en', en],
  ['ja', ja],
] as const

describe('插件过载降级文案本地化完整性', () => {
  it.each(LOCALES)('%s 提供 overloaded 文案且保留重试占位符', (_name, locale) => {
    const message = locale.api.plugin.overloaded
    expect(message).toBeTruthy()
    expect(message).toContain('{retry_after}')
  })
})
