import {createI18n} from 'vue-i18n'
import zhCN from './locales/zh-CN'
import zhTW from './locales/zh-TW'
import en from './locales/en'
import ja from './locales/ja'

export const I18N_STORAGE_KEY = 'tenon-locale'
export const DEFAULT_LOCALE = 'zh-CN' as const
export const LOCALE_CHANGED_EVENT = 'tenon:locale-changed'
export const LOCALES = [
  { value: 'zh-CN', vuetify: 'zhHans', labelKey: 'language.zhCN' },
  { value: 'zh-TW', vuetify: 'zhHant', labelKey: 'language.zhTW' },
  { value: 'en', vuetify: 'en', labelKey: 'language.en' },
  { value: 'ja', vuetify: 'ja', labelKey: 'language.ja' },
] as const

const messages = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  en,
  ja,
}

export type SupportedLocale = typeof LOCALES[number]['value']
const localeValues: readonly SupportedLocale[] = LOCALES.map((locale) => locale.value)

export function normalizeLocale(locale: string | null | undefined): SupportedLocale {
  if (!locale) return DEFAULT_LOCALE
  const normalized = locale.replace('_', '-')
  const lowerLocale = normalized.toLowerCase()

  if (lowerLocale.startsWith('zh-hant') || lowerLocale === 'zh-tw' || lowerLocale === 'zh-hk') {
    return 'zh-TW'
  }
  if (lowerLocale.startsWith('zh')) {
    return 'zh-CN'
  }
  if (lowerLocale.startsWith('ja')) {
    return 'ja'
  }
  if (lowerLocale.startsWith('en')) {
    return 'en'
  }

  return localeValues.includes(normalized as SupportedLocale) ? normalized as SupportedLocale : DEFAULT_LOCALE
}

export function getStoredLocale() {
  if (typeof window === 'undefined') return DEFAULT_LOCALE

  const savedLocale = window.localStorage.getItem(I18N_STORAGE_KEY)
  if (savedLocale) return normalizeLocale(savedLocale)

  return normalizeLocale(window.navigator?.language)
}

export function getVuetifyLocale(locale = getStoredLocale()) {
  return LOCALES.find((item) => item.value === normalizeLocale(locale))?.vuetify || 'zhHans'
}

export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: getStoredLocale(),
  fallbackLocale: DEFAULT_LOCALE,
  messages,
  missingWarn: import.meta.env.DEV,
  fallbackWarn: import.meta.env.DEV,
})

export function setLocale(locale: string) {
  const nextLocale = normalizeLocale(locale)

  i18n.global.locale.value = nextLocale as typeof i18n.global.locale.value
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(I18N_STORAGE_KEY, nextLocale)
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = nextLocale
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LOCALE_CHANGED_EVENT, { detail: { locale: nextLocale } }))
  }

  return nextLocale
}

setLocale(getStoredLocale())

export default i18n
