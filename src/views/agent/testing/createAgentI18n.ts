import { createI18n } from 'vue-i18n'

import en from '@/i18n/locales/en'
import zhCN from '@/i18n/locales/zh-CN'

/**
 * 用宿主真实语言包创建 vue-i18n 实例。
 *
 * Agent 界面已静态化进宿主，文案在宿主的 `agent.*` 命名空间里。测试挂载
 * 真实语言包，既保持断言语义（断言用户真正看到的文案），也顺带验证语言包
 * 内容本身可用。
 *
 * @param locale 语言，默认 zh-CN。
 * @returns 已配置的 vue-i18n 实例。
 */
export function createAgentCoreI18n(locale: 'zh-CN' | 'en' = 'zh-CN') {
  return createI18n({
    legacy: false,
    locale,
    fallbackLocale: 'zh-CN',
    messages: {
      'zh-CN': zhCN,
      en,
    },
  })
}