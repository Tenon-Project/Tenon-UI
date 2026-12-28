import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import MessageNotice from './MessageNotice.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))

const stubs = {
  'v-icon': { template: '<i aria-hidden="true" />' },
  'v-btn': {
    props: ['to', 'disabled'],
    template: '<button :data-to="to" :disabled="disabled"><slot /></button>',
  },
}
describe('品牌站内信', () => {
  it('renders legacy plaintext literally, including XSS and line breaks', () => {
    const malicious = '<img src=x onerror=alert(1)>\n第二行'
    const wrapper = mount(MessageNotice, {
      props: { message: { title: '标题', content: malicious, source: 'plugin:example', linkUrl: 'javascript:alert(1)' }, categoryLabel: '插件通知' },
      global: { stubs },
    })
    expect(wrapper.get('.notice-body').text()).toBe(malicious)
    expect(wrapper.find('.notice-body img').exists()).toBe(false)
    expect(wrapper.find('.notice-cta').exists()).toBe(false)
    wrapper.unmount()
  })

  it('renders plugin labels and fields only as text', () => {
    const malicious = '<img src=x onerror=alert(1)>'
    const wrapper = mount(MessageNotice, {
      props: { message: { title: 'Report', source: 'plugin:example', content: 'Original',
        noticePresentation: { icon: 'mdi-file-outline', body: malicious,
          facts: [{ labels: { en: malicious }, value: malicious }] } }, categoryLabel: 'Plugin' },
      global: { stubs },
    })
    expect(wrapper.get('.notice-facts dt').text()).toBe(malicious)
    expect(wrapper.get('.notice-facts dd').text()).toBe(malicious)
    expect(wrapper.get('.notice-body').text()).toBe(malicious)
    expect(wrapper.find('.notice-content img').exists()).toBe(false)
    wrapper.unmount()
  })

  it('uses the actual internal route and prevents navigation on preview', async () => {
    const wrapper = mount(MessageNotice, {
      props: { message: { title: '标题', linkUrl: '/message?id=42', linkLabel: '查看' }, categoryLabel: '系统' },
      global: { stubs },
    })
    expect(wrapper.get('.notice-cta button').attributes('data-to')).toBe('/message?id=42')
    await wrapper.setProps({ preview: true })
    expect(wrapper.get('.notice-cta button').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.notice-cta button').attributes('data-to')).toBeUndefined()
    await wrapper.setProps({ preview: false, message: { title: '标题', linkUrl: '//example.test' } })
    expect(wrapper.find('.notice-cta').exists()).toBe(false)
    wrapper.unmount()
  })
})
