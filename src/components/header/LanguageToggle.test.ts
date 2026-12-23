import { describe, it, expect, vi } from 'vitest'

vi.mock('vuetify', () => ({
  useDisplay: () => ({ smAndDown: { value: false } }),
  useLocale: () => ({ current: { value: 'zhHans' } }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
    locale: { value: 'zh-CN' },
  }),
}))

vi.mock('@/i18n', () => ({
  LOCALES: [
    { value: 'zh-CN', vuetify: 'zhHans', labelKey: 'language.zhCN' },
    { value: 'zh-TW', vuetify: 'zhHant', labelKey: 'language.zhTW' },
    { value: 'en', vuetify: 'en', labelKey: 'language.en' },
    { value: 'ja', vuetify: 'ja', labelKey: 'language.ja' },
  ],
  setLocale: vi.fn((locale: string) => locale),
  getVuetifyLocale: vi.fn(() => 'zhHans'),
}))

import { mount } from '@vue/test-utils'
import LanguageToggle from '@/components/header/LanguageToggle.vue'

const stubs = {
  'v-menu': {
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
  },
  'v-tooltip': {
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
    props: ['text'],
  },
  'v-btn': {
    template: '<button :data-icon="icon" :aria-label="ariaLabel" @click="$emit(\'click\')"><slot /></button>',
    props: ['icon', 'variant', 'ariaLabel'],
  },
  'v-list': {
    template: '<div role="listbox"><slot /></div>',
    props: ['density', 'minWidth', 'ariaLabel', 'role'],
  },
  'v-list-item': {
    template: '<div role="option" :data-active="active" :aria-selected="ariaSelected" @click="$emit(\'click\')"><span>{{ title }}</span><slot /><slot name="append" /></div>',
    props: ['active', 'title', 'disabled', 'ariaSelected'],
  },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<span :data-icon="icon" :data-color="color" />', props: ['icon', 'color', 'size'] },
}

describe('LanguageToggle', () => {
  it('renders the language toggle button', () => {
    const wrapper = mount(LanguageToggle, { global: { stubs } })
    expect(wrapper.find('button').exists()).toBe(true)
    expect(wrapper.find('button').attributes('data-icon')).toBe('mdi-translate')
  })

  it('renders language options from LOCALES', () => {
    const wrapper = mount(LanguageToggle, { global: { stubs } })
    const items = wrapper.findAll('[role="option"]')
    expect(items.length).toBeGreaterThanOrEqual(4)
  })

  it('marks the current language with active state and check icon', () => {
    const wrapper = mount(LanguageToggle, { global: { stubs } })
    const selected = wrapper.find('[role="option"][data-active="true"]')
    expect(selected.exists()).toBe(true)
    expect(selected.text()).toContain('language.zhCN')
    expect(selected.find('[data-icon="mdi-check"]').exists()).toBe(true)
    // 选中态与勾号已标明当前语言，菜单不再重复渲染「当前语言」摘要行
    expect(wrapper.find('[data-test="language-toggle-summary"]').exists()).toBe(false)
    expect(wrapper.find('hr').exists()).toBe(false)
  })

  it('calls setLocale when a language is clicked', async () => {
    const { setLocale } = await import('@/i18n')
    const wrapper = mount(LanguageToggle, { global: { stubs } })
    const items = wrapper.findAll('[role="option"]')
    await items[0].trigger('click')
    expect(setLocale).toHaveBeenCalled()
  })
})
