import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => `t:${key}`,
  }),
}))

import SystemLoadingPage from './SystemLoadingPage.vue'

describe('SystemLoadingPage', () => {
  it('renders an accessible system loading surface using app i18n text', () => {
    const wrapper = mount(SystemLoadingPage, {
      global: {
        stubs: {
          'v-icon': {
            props: ['icon'],
            template: '<i :data-icon="icon"><slot /></i>',
          },
          'v-progress-linear': {
            template: '<div class="v-progress-linear" />',
          },
        },
      },
    })

    const loadingPage = wrapper.get('[data-test="system-loading-page"]')

    expect(loadingPage.attributes('role')).toBe('status')
    expect(loadingPage.attributes('aria-live')).toBe('polite')
    expect(loadingPage.text()).toContain('t:app.loading.title')
    expect(loadingPage.text()).toContain('t:app.loading.subtitle')
    expect(wrapper.findAll('.system-loading-page__step')).toHaveLength(3)
  })
})
