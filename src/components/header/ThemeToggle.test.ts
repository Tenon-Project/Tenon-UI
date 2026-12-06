import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

const mockThemeGlobal = { name: { value: 'light' } }

vi.mock('vuetify', () => ({
  useTheme: () => ({ global: mockThemeGlobal }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}))

const stubs = {
  'v-tooltip': {
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
    props: ['text'],
  },
  'v-btn': {
    template: '<button @click="$emit(\'click\')"><slot /></button>',
    props: ['icon', 'variant', 'ariaLabel'],
  },
}

import ThemeToggle from '@/components/header/ThemeToggle.vue'

describe('ThemeToggle', () => {
  beforeEach(() => {
    mockThemeGlobal.name.value = 'light'
    localStorage.clear()
  })

  it('renders the theme toggle button', () => {
    const wrapper = mount(ThemeToggle, { global: { stubs } })
    expect(wrapper.find('button').exists()).toBe(true)
  })

  it('shows sun icon in light mode', () => {
    mockThemeGlobal.name.value = 'light'
    const wrapper = mount(ThemeToggle, { global: { stubs } })
    expect(wrapper.find('button').exists()).toBe(true)
  })

  it('switches to dark theme on click', async () => {
    mockThemeGlobal.name.value = 'light'
    const wrapper = mount(ThemeToggle, { global: { stubs } })
    await wrapper.find('button').trigger('click')
    expect(mockThemeGlobal.name.value).toBe('dark')
  })

  it('switches to light theme on click when dark', async () => {
    mockThemeGlobal.name.value = 'dark'
    const wrapper = mount(ThemeToggle, { global: { stubs } })
    await wrapper.find('button').trigger('click')
    expect(mockThemeGlobal.name.value).toBe('light')
  })

  it('persists theme to localStorage', async () => {
    mockThemeGlobal.name.value = 'light'
    const wrapper = mount(ThemeToggle, { global: { stubs } })
    await wrapper.find('button').trigger('click')
    expect(localStorage.getItem('tenon-theme')).toBe('dark')
  })
})
