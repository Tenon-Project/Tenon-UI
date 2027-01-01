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

  it('ignores an obsolete config entry when switching plugins before the metadata response', async () => {
    let resolveOld!: (value: unknown) => void
    mocks.getPluginConfigApi.mockImplementation((pluginId: string) =>
      pluginId === 'plugin-a'
        ? new Promise(resolve => { resolveOld = resolve })
        : Promise.resolve({ data: { entry: { entry_file: 'BConfig.vue' } } }),
    )
    mocks.loadPluginVueComponent.mockImplementation(async (_pluginId: string, file: string) => ({
      template: '<div class="fake-config">' + file + '</div>',
    }))
    const wrapper = mount(PluginConfigPanel, {
      props: { pluginId: 'plugin-a', pluginName: 'A' },
      global: { stubs },
    })
    await wrapper.setProps({ pluginId: 'plugin-b', pluginName: 'B' })
    await flushPromises()
    expect(wrapper.find('.fake-config').text()).toBe('BConfig.vue')
    resolveOld({ data: { entry: { entry_file: 'AConfig.vue' } } })
    await flushPromises()

    expect(wrapper.find('.fake-config').text()).toBe('BConfig.vue')
    expect(mocks.loadPluginVueComponent).toHaveBeenCalledTimes(1)
    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith('plugin-b', 'BConfig.vue', expect.anything())
  })

  it('ignores a stale component completion after the new plugin has rendered', async () => {
    let resolveOld!: (value: unknown) => void
    mocks.getPluginConfigApi.mockImplementation(async (pluginId: string) => ({
      data: { entry: { entry_file: pluginId + '.vue' } },
    }))
    mocks.loadPluginVueComponent.mockImplementation((pluginId: string) =>
      pluginId === 'plugin-a'
        ? new Promise(resolve => { resolveOld = resolve })
        : Promise.resolve({ template: '<div class="fake-config">B</div>' }),
    )
    const wrapper = mount(PluginConfigPanel, {
      props: { pluginId: 'plugin-a', pluginName: 'A' },
      global: { stubs },
    })
    await flushPromises()
    await wrapper.setProps({ pluginId: 'plugin-b', pluginName: 'B' })
    await flushPromises()
    expect(wrapper.find('.fake-config').text()).toBe('B')
    resolveOld({ template: '<div class="fake-config">A</div>' })
    await flushPromises()

    expect(wrapper.find('.fake-config').text()).toBe('B')
  })

  it('does not clear the current loading state or show an obsolete request error', async () => {
    let rejectOld!: (reason: Error) => void
    let resolveNew!: (value: unknown) => void
    mocks.getPluginConfigApi.mockImplementation((pluginId: string) => new Promise((resolve, reject) => {
      if (pluginId === 'plugin-a') rejectOld = reject
      else resolveNew = resolve
    }))
    const wrapper = mount(PluginConfigPanel, {
      props: { pluginId: 'plugin-a', pluginName: 'A' },
      global: { stubs },
    })
    await wrapper.setProps({ pluginId: 'plugin-b', pluginName: 'B' })
    rejectOld(new Error('obsolete plugin failed'))
    await flushPromises()

    expect(wrapper.find('.loading-spinner').exists()).toBe(true)
    expect(mocks.showRequestError).not.toHaveBeenCalled()
    resolveNew({ data: { entry: null } })
    await flushPromises()
    expect(wrapper.find('.loading-spinner').exists()).toBe(false)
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
