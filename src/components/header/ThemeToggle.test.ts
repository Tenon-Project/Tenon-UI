import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ThemeToggle from './ThemeToggle.vue'
import { themePreference } from '@/shared/theme/preference'

vi.mock('vuetify', () => ({ useDisplay: () => ({ smAndDown: { value: false } }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const stubs = {
  'v-menu': { template: '<div><slot name="activator" :props="{}" /><slot /></div>' },
  'v-tooltip': { template: '<div><slot name="activator" :props="{}" /></div>' },
  'v-btn': { template: '<button><slot /></button>' },
  'v-list': { template: '<div><slot /></div>' },
  'v-list-item': { template: '<button @click="$emit(&quot;click&quot;)"><slot /><slot name="append" /></button>', emits: ['click'] },
  'v-icon': true,
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    themePreference.setPreference('system')
    localStorage.clear()
  })

  it('offers three choices, identifies the current preference and preserves the account menu event', async () => {
    const wrapper = mount(ThemeToggle, { props: { menuItem: true }, global: { stubs } })
    expect(wrapper.find('[data-test="header-theme-action"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="theme-option-system"]').attributes('aria-selected')).toBe('true')
    for (const choice of ['light', 'dark', 'system'] as const) {
      await wrapper.find(`[data-test="theme-option-${choice}"]`).trigger('click')
      expect(themePreference.preference.value).toBe(choice)
      expect(localStorage.getItem('tenon-theme')).toBe(choice)
      expect(wrapper.find(`[data-test="theme-option-${choice}"]`).attributes('aria-selected')).toBe('true')
    }
    expect(wrapper.emitted('selected')).toHaveLength(3)
  })

  it('preserves a standalone icon button with accessible theme choices', () => {
    const wrapper = mount(ThemeToggle, { global: { stubs } })
    expect(wrapper.find('[data-test="header-theme-action"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="theme-option-system"]').exists()).toBe(true)
  })
})
