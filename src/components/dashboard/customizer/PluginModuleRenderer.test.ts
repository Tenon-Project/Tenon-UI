import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, markRaw } from 'vue'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/modules/dashboard/pluginLoader', () => ({ loadPluginDashboardComponent: mocks.load }))
import PluginModuleRenderer from './PluginModuleRenderer.vue'

const component = (name: string) => markRaw(defineComponent({
  setup: () => () => h('div', { class: 'loaded-dashboard-module' }, name),
}))

describe('PluginModuleRenderer', () => {
  it('loads the newest plugin definition when an earlier component remains pending', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    let resolveOld!: (value: unknown) => void
    mocks.load.mockImplementation((definition: { pluginId: string }) => definition.pluginId === 'plugin-a'
      ? new Promise(resolve => { resolveOld = resolve })
      : Promise.resolve(component('B')))
    const wrapper = mount(PluginModuleRenderer, {
      props: { item: {}, definition: { pluginId: 'plugin-a' } },
      global: { stubs: { 'v-progress-circular': true, 'v-icon': true } },
    })
    await wrapper.setProps({ definition: { pluginId: 'plugin-b' } })
    await flushPromises()
    resolveOld(component('A'))
    await flushPromises()
    expect(wrapper.find('.loaded-dashboard-module').text()).toBe('B')
    wrapper.unmount()
    vi.unstubAllGlobals()
  })
})
