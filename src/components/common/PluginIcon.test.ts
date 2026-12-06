import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import PluginIcon from './PluginIcon.vue'

const stubs = {
  'v-icon': { template: '<i><slot /></i>' },
}

describe('PluginIcon', () => {
  it('does not turn plugin metadata into an image navigation or CSS URL', () => {
    const wrapper = mount(PluginIcon, {
      props: {
        icon: {
          type: 'image',
          url: 'javascript:alert(1)',
          background: 'url(https://attacker.invalid/pixel)',
        },
      },
      global: { stubs },
    })

    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.attributes('style') || '').not.toContain('url(')
  })

  it('keeps an HTTPS image and hexadecimal background metadata', () => {
    const wrapper = mount(PluginIcon, {
      props: {
        icon: {
          type: 'image',
          url: 'https://cdn.example.test/icon.svg',
          background: '#1234AB',
        },
      },
      global: { stubs },
    })

    expect(wrapper.get('img').attributes('src')).toBe('https://cdn.example.test/icon.svg')
    expect(wrapper.attributes('style')).toContain('background: #1234AB')
  })
})
