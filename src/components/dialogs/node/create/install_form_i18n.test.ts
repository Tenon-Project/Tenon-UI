import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'

const FORM_FILES = [
  'src/components/dialogs/node/addNode.vue',
  'src/components/dialogs/node/NodeConfigGuide.vue',
  'src/components/dialogs/node/wizard/StepNodeInfoSingle.vue',
  'src/components/dialogs/node/wizard/StepNodeInfoBatch.vue',
  'src/components/dialogs/node/wizard/StepDeployConfig.vue',
  'src/components/dialogs/node/wizard/SafeConfigSelector.vue',
  'src/components/dialogs/node/wizard/SshConnectionForm.vue',
  'src/components/dialogs/node/wizard/ManualDeployGuide.vue',
  'src/components/dialogs/node/wizard/BatchInstallBoard.vue',
]

const LOCALES: ReadonlyArray<readonly [string, unknown]> = [
  ['zh-CN', zhCN],
  ['zh-TW', zhTW],
  ['en', en],
  ['ja', ja],
]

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

describe('节点创建向导本地化 key', () => {
  const keys = collectStaticKeys()

  it('收集到的 key 覆盖 3 步向导与共享部署组件关键文案', () => {
    expect(keys.length).toBeGreaterThan(30)
    expect(keys).toContain('node.control.install.wizard.steps.info')
    expect(keys).toContain('node.control.install.wizard.steps.deploy')
    expect(keys).toContain('node.control.install.wizard.steps.result')
    expect(keys).toContain('node.control.install.wizard.probe.button')
    expect(keys).toContain('node.control.install.form.allowUnknownHost')
    expect(keys).toContain('node.control.install.form.autoElevateRoot')
    expect(keys).toContain('node.security.allowedIpSyncHint')
  })

  for (const [name, locale] of LOCALES) {
    it(`${name} 覆盖向导引用的全部静态 key`, () => {
      const missing = keys.filter((key) => !hasMessage(locale, key))
      expect(missing, `${name} 缺少: ${missing.join(', ')}`).toEqual([])
    })
  }
})
