import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

// 统一状态组件通过 useI18n 取默认文案，测试里直接回显 key。
vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))

import NodeOfflineOverlay from './nodeOfflineOverlay.vue'

describe('NodeOfflineOverlay', () => {
  it('renders an in-flow state instead of a viewport overlay', () => {
    const wrapper = mount(NodeOfflineOverlay, {
      props: { flag: true },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: { VIcon: { template: '<i />' } },
      },
    })

    expect(wrapper.find('[data-testid="node-offline-state"]').exists()).toBe(true)
    expect(wrapper.html()).not.toContain('v-overlay')
  })

  it('does not leave an empty status region when the node is online', () => {
    const wrapper = mount(NodeOfflineOverlay, {
      props: { flag: false },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: { VIcon: { template: '<i />' } },
      },
    })

    expect(wrapper.find('[data-testid="node-offline-state"]').exists()).toBe(false)
  })
})
