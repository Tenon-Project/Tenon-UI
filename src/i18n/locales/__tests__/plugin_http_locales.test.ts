import { describe, expect, it } from 'vitest'

import en from '@/i18n/locales/en'
import zhCN from '@/i18n/locales/zh-CN'

const PLUGIN_HTTP_KEYS = [
  'pluginHttpRawHostAccessDenied',
  'pluginHttpAbsoluteUrlDenied',
  'pluginHttpHostApiDenied',
  'pluginHttpCrossPluginDenied',
  'pluginHttpPathTraversal',
]

describe('plugin HTTP SDK 本地化完整性', () => {
  it('zh-CN 和 en 包含插件 HTTP 安全错误文案', () => {
    for (const key of PLUGIN_HTTP_KEYS) {
      expect(zhCN.api.common[key as keyof typeof zhCN.api.common]).toBeTruthy()
      expect(en.api.common[key as keyof typeof en.api.common]).toBeTruthy()
    }
  })
})
