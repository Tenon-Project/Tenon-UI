/**
 * 存储面板实际使用的 i18n key 必须能解析到真实文案。
 *
 * 集合比对（locale_parity）只能发现"某语言少了 key"，发现不了"所有语言都把
 * 段落插错父级"——那种情况下四份语言包 key 集合一致，但运行时全部查空。
 * 这里直接按组件里出现的 `t()` / `$t()` key 逐个解析。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'

const LOCALES: Array<[string, Record<string, unknown>]> = [
  ['zh-CN', zhCN as Record<string, unknown>],
  ['en', en as Record<string, unknown>],
  ['ja', ja as Record<string, unknown>],
  ['zh-TW', zhTW as Record<string, unknown>],
]

function resolveKey(locale: Record<string, unknown>, key: string): unknown {
  let current: unknown = locale
  for (const part of key.split('.')) {
    if (current === null || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

function keysUsedByPanel(): string[] {
  const panelDir = resolve(__dirname, '../../../modules/nodes/node-control/panels')
  const storageSubDir = resolve(panelDir, 'storage')
  const files = [
    resolve(panelDir, 'StoragePanel.vue'),
    ...readdirSync(storageSubDir)
      .filter((name) => /\.(vue|ts)$/.test(name))
      .map((name) => resolve(storageSubDir, name)),
  ]
  const found = new Set<string>()
  // 覆盖 t('...') / $t('...') / :hint="$t('...')" 等形态，排除 emit('...') 等尾字母为 t 的标识符。
  const pattern = /(?:^|[^A-Za-z0-9_])\$?t\(\s*['"]([A-Za-z0-9_.]+)['"]/g
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(source)) !== null) {
      found.add(match[1])
    }
  }
  return [...found].sort()
}

describe('StoragePanel i18n keys', () => {
  const keys = keysUsedByPanel()

  it('panel uses a non-trivial number of keys', () => {
    expect(keys.length).toBeGreaterThan(40)
  })

  it.each(LOCALES)('%s resolves every key used by the panel', (_name, locale) => {
    const missing = keys.filter((key) => {
      const value = resolveKey(locale, key)
      return typeof value !== 'string' || value.length === 0
    })
    expect(missing).toEqual([])
  })

  it('storage namespace lives under node, not under node.control', () => {
    for (const [name, locale] of LOCALES) {
      const node = locale.node as Record<string, unknown> | undefined
      expect(node, `${name} 缺少 node 命名空间`).toBeTruthy()
      expect(node?.storage, `${name} 的 storage 不在 node 下`).toBeTruthy()
      const control = node?.control as Record<string, unknown> | undefined
      expect(control?.storage, `${name} 的 storage 被错放在 node.control 下`).toBeUndefined()
    }
  })

  it('storage tab label exists under node.control.tabs', () => {
    for (const [name, locale] of LOCALES) {
      const tabs = resolveKey(locale, 'node.control.tabs') as Record<string, unknown> | undefined
      expect(tabs?.storage, `${name} 缺少 node.control.tabs.storage`).toBeTruthy()
    }
  })
})
