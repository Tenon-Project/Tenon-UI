import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'

const FORM_FILES = [
  'src/components/dialogs/node/create/single_mode.vue',
  'src/components/dialogs/node/create/multiple_mode.vue',
]

const LOCALES: ReadonlyArray<readonly [string, unknown]> = [
  ['zh-CN', zhCN],
  ['zh-TW', zhTW],
  ['en', en],
  ['ja', ja],
]

/**
 * 提取模板/脚本里以字面量形式出现的翻译 key。
 *
 * 只匹配 `t('a.b')` / `$t('a.b')` 这类静态 key；`t(item.labelKey)` 这类
 * 运行时拼接的 key 不在静态校验范围内。
 */
function collectStaticKeys(): string[] {
  const keys = new Set<string>()
  for (const file of FORM_FILES) {
    const source = readFileSync(resolve(process.cwd(), file), 'utf8')
    for (const match of source.matchAll(/(?<![A-Za-z0-9_$])\$?t\('([^']+)'(?=[,)])/g)) {
      keys.add(match[1])
    }
  }
  return [...keys].sort()
}

const UNSAFE_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

function hasMessage(locale: unknown, key: string): boolean {
  let node: unknown = locale
  for (const segment of key.split('.')) {
    if (UNSAFE_PATH_SEGMENTS.has(segment)) return false
    if (node === null || typeof node !== 'object') return false
    node = (node as Record<string, unknown>)[segment]
  }
  return typeof node === 'string' && node.length > 0
}

describe('节点创建表单本地化 key', () => {
  const keys = collectStaticKeys()

  it('收集到的 key 覆盖安装表单的关键文案', () => {
    expect(keys.length).toBeGreaterThan(20)
    expect(keys).toContain('node.control.install.form.allowUnknownHost')
    expect(keys).toContain('node.control.install.wizard.enableDocker')
    expect(keys).toContain('node.control.install.form.authMethod')
    expect(keys).toContain('node.control.install.form.autoElevateRoot')
    expect(keys).toContain('node.control.install.form.autoElevateRootHint')
    expect(keys).toContain('node.security.allowedIpSyncHint')
  })

  for (const [name, locale] of LOCALES) {
    it(`${name} 覆盖节点创建表单引用的全部静态 key`, () => {
      const missing = keys.filter(key => !hasMessage(locale, key))
      expect(missing, `${name} 缺少: ${missing.join(', ')}`).toEqual([])
    })
  }
})
