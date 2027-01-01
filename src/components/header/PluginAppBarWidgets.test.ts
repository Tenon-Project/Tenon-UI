import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  listPluginFrontendComponents: vi.fn(),
  loadPluginVueComponent: vi.fn(),
  hasPermission: vi.fn(),
}))

vi.mock('@/shared/api/plugins', () => ({
  getPluginComponentsApi: vi.fn(),
}))

vi.mock('@/scripts/plugins/runtimeLoader', () => ({
  loadPluginVueComponent: (...args: any[]) => mocks.loadPluginVueComponent(...args),
  listPluginFrontendComponents: (...args: any[]) => mocks.listPluginFrontendComponents(...args),
  listPluginMenuComponents: vi.fn(),
  invalidatePluginComponentsCatalog: vi.fn(),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: (...args: any[]) => mocks.hasPermission(...args),
}))

vi.mock('@/scripts/plugins/pluginHttpClient', () => ({
  createPluginHttpClient: () => ({ request: vi.fn() }),
}))

vi.mock('vue3-eventbus', () => ({
  default: {
    on: vi.fn(),
    off: vi.fn(),
  },
}))

import PluginAppBarWidgets from './PluginAppBarWidgets.vue'
import bus from 'vue3-eventbus'
import busConstant from '@/scripts/constant/bus_constant'

describe('PluginAppBarWidgets', () => {
  it('loads permitted dynamic app_bar plugin components on mount', async () => {
    mocks.listPluginFrontendComponents.mockResolvedValue([{
      plugin_id: 'example-plugin',
      component_name: 'CustomWidget',
      component_type: 'app_bar',
      entry_file: 'CustomWidget.vue',
    }])
    mocks.hasPermission.mockReturnValue(true)
    mocks.loadPluginVueComponent.mockResolvedValue(defineComponent({
      setup() {
        return () => h('button', { class: 'custom-widget' }, 'custom')
      },
    }))

    const wrapper = mount(PluginAppBarWidgets)
    await flushPromises()

    // app_bar 挂件框架首屏立即加载（重内容由挂件自身在交互时加载）
    expect(mocks.listPluginFrontendComponents).toHaveBeenCalledWith('app_bar')
    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith(
      'example-plugin',
      'CustomWidget.vue',
      expect.objectContaining({ component_name: 'CustomWidget' }),
    )
    expect(wrapper.find('.custom-widget').exists()).toBe(true)
  })

  it('does not restore an unloaded plugin from an older component request', async () => {
    const widget = {
      plugin_id: 'example-plugin',
      component_name: 'CustomWidget',
      component_type: 'app_bar',
      entry_file: 'CustomWidget.vue',
    }
    let resolveOld!: (value: unknown) => void
    mocks.listPluginFrontendComponents.mockResolvedValueOnce([widget]).mockResolvedValueOnce([])
    mocks.hasPermission.mockReturnValue(true)
    mocks.loadPluginVueComponent.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
    const wrapper = mount(PluginAppBarWidgets)
    await flushPromises()
    const update = vi.mocked(bus.on).mock.calls.filter((call: unknown[]) => call[0] === busConstant.UPDATE_PLUGIN_MENU).at(-1)?.[1]
    expect(update).toBeDefined()
    update!()
    await flushPromises()
    resolveOld(defineComponent({ setup: () => () => h('button', { class: 'stale-widget' }, 'stale') }))
    await flushPromises()
    expect(wrapper.find('.stale-widget').exists()).toBe(false)
    wrapper.unmount()
  })

})
