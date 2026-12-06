import { createI18n } from 'vue-i18n'

import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'
import type { SupportedLocale } from '@/i18n'

/**
 * 组件单测使用的 vue-i18n 实例。
 *
 * 历史用例图省事写成 `createI18n({ locale: 'zh', messages: { zh: {} } })`，
 * 空消息表会让每个 `t()` 都打一条 `[intlify] Not found ... key in 'zh'`，
 * 并且断言拿到的是原始 key 而不是用户真正看到的文案。这里统一装配真实的
 * 四套 locale，让测试输出干净、断言与线上文案一致。
 *
 * @param locale 初始 locale，默认 zh-CN（与产品默认一致）。
 * @returns 已装载全部 locale 的 i18n 实例。
 */
export function createTestI18n(locale: SupportedLocale = 'zh-CN') {
  return createI18n({
    legacy: false,
    globalInjection: true,
    locale,
    fallbackLocale: 'zh-CN',
    messages: { 'zh-CN': zhCN, 'zh-TW': zhTW, en, ja },
    // 真实缺键属于缺陷，测试里要能被看到而不是静默回退。
    missingWarn: true,
    fallbackWarn: false,
  })
}
