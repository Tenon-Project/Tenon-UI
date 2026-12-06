import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  axiosGet: vi.fn(),
  loadPluginVueComponent: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: (...args: any[]) => mocks.axiosGet(...args),
  },
}))

vi.mock('@/scripts/plugins/runtimeLoader', () => ({
  loadPluginVueComponent: (...args: any[]) => mocks.loadPluginVueComponent(...args),
}))

describe('ScreenPluginHook', () => {
  beforeEach(() => {
    vi.resetModules()
    mocks.axiosGet.mockReset()
    mocks.loadPluginVueComponent.mockReset()
  })

  it('loads hook configuration from the screen API', async () => {
    mocks.axiosGet.mockResolvedValue({
      data: {
        status: 1,
        data: {
          panels: { hidden: [], replaced: {}, added: [] },
          stats: { hidden: [], added: [] },
        },
      },
    })
    const { ScreenPluginHook } = await import('./screenPluginHook')

    const hooks = await ScreenPluginHook.loadHooks()

    expect(mocks.axiosGet).toHaveBeenCalledWith('/api/screen/hooks')
    expect(hooks.panels.added).toEqual([])
  })

  it('delegates screen panel loading to the shared plugin runtime loader', async () => {
    const runtimeComponent = { name: 'AgentScreenPanel' }
    mocks.loadPluginVueComponent.mockResolvedValue(runtimeComponent)
    const panel = {
      id: 'agent-panel',
      entry_file: 'AgentScreenPanel.vue',
      frontend_dependencies: ['vue-i18n'],
      styles: ['panel.css'],
      scripts: ['panel.js'],
      props: { apiBase: '/api/plugins/example-agent' },
    }
    const { ScreenPluginHook } = await import('./screenPluginHook')

    const component = await ScreenPluginHook.loadComponent('example-agent', panel)

    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith(
      'example-agent',
      'AgentScreenPanel.vue',
      panel,
    )
    expect(component).toBe(runtimeComponent)
  })

  it('keeps the legacy string entry form working', async () => {
    const runtimeComponent = { name: 'LegacyPanel' }
    mocks.loadPluginVueComponent.mockResolvedValue(runtimeComponent)
    const { ScreenPluginHook } = await import('./screenPluginHook')

    await ScreenPluginHook.loadComponent('legacy-plugin', 'LegacyPanel.vue')

    expect(mocks.loadPluginVueComponent).toHaveBeenCalledWith(
      'legacy-plugin',
      'LegacyPanel.vue',
      {},
    )
  })
})
