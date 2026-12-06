import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getPluginConfigApi: vi.fn(),
  loadPluginVueComponent: vi.fn(),
  showRequestError: vi.fn(),
}))

vi.mock('@/shared/api/plugins', () => ({
  getPluginConfigApi: (...args: unknown[]) => mocks.getPluginConfigApi(...args),
}))

vi.mock('@/shared/api/paths', () => ({
  apiPluginsPath: () => '/api/plugins',
}))

vi.mock('@/scripts/plugins/runtimeLoader', () => ({
  loadPluginVueComponent: (...args: unknown[]) => mocks.loadPluginVueComponent(...args),
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: () => mocks.showRequestError(),
}))

vi.mock('@/scripts/utils/message.js', () => ({
  default: { showSuccess: vi.fn(), showError: vi.fn() },
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      if (params && 'error' in params) return `${key}: ${params.error}`
      return key
    },
    te: (key: string) => Boolean(key),
  }),
}))

import PluginConfigPanel from './PluginConfigPanel.vue'

const passthroughStub = { template: '<div><slot /></div>' }
const stubs = {
  'v-alert': passthroughStub,
  'v-btn': passthroughStub,
  'v-progress-circular': { template: '<i class="loading-spinner" />' },
}

describe('settings PluginConfigPanel', () => {
  beforeEach(() => {
    mocks.getPluginConfigApi.mockReset()
    mocks.loadPluginVueComponent.mockReset()
    mocks.showRequestError.mockClear()
  })

  it('renders the plugin config component with pluginId and apiBase props', async () => {
    mocks.getPluginConfigApi.mockResolvedValue({
      data: { entry: { entry_file: 'AIConfig.vue', title: 'AI 配置', props: { keepMe: true } } },
    })
    mocks.loadPluginVueComponent.mockResolvedValue({
      template: '<div class="fake-config">{{ pluginId }}|{{ apiBase }}|{{ keepMe }}</div>',
      props: ['pluginId', 'apiBase', 'keepMe'],
    })

    const wrapper = mount(PluginConfigPanel, {
      props: { pluginId: 'example-agent', pluginName: 'AI 配置' },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('.fake-config').exists()).toBe(true)
    expect(wrapper.find('.fake-config').text()).toBe('example-agent|/api/plugins|true')
    expect(mocks.getPluginConfigApi).toHaveBeenCalledWith('example-agent')
    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith(
      'example-agent', 'AIConfig.vue',
      expect.objectContaining({ entry_file: 'AIConfig.vue' }),
    )
  })

  it('shows a retriable error alert when the config API fails', async () => {
    mocks.getPluginConfigApi.mockRejectedValue(new Error('network down'))
    const wrapper = mount(PluginConfigPanel, {
      props: { pluginId: 'broken-plugin', pluginName: '坏掉的插件' },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('network down')
    expect(mocks.showRequestError).toHaveBeenCalled()
  })

  it('shows fallback info when the plugin declares no config component', async () => {
    mocks.getPluginConfigApi.mockResolvedValue({ data: { entry: null } })
    const wrapper = mount(PluginConfigPanel, {
      props: { pluginId: 'plain-plugin', pluginName: '普通插件' },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('.fake-config').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('network down')
  })

  it('reloads the config when the pluginId prop changes', async () => {
    mocks.getPluginConfigApi.mockResolvedValue({ data: { entry: null } })
    const wrapper = mount(PluginConfigPanel, {
      props: { pluginId: 'plugin-a', pluginName: 'A' },
      global: { stubs },
    })
    await flushPromises()
    await wrapper.setProps({ pluginId: 'plugin-b', pluginName: 'B' })
    await flushPromises()

    expect(mocks.getPluginConfigApi).toHaveBeenNthCalledWith(1, 'plugin-a')
    expect(mocks.getPluginConfigApi).toHaveBeenNthCalledWith(2, 'plugin-b')
  })
})
