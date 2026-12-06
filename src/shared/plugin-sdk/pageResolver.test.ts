import { describe, expect, it, vi } from 'vitest'

import { resolvePluginPageComponent, type PluginPageComponentMeta } from './pageResolver'

describe('resolvePluginPageComponent', () => {
  it('selects the most specific matching page component only', () => {
    const components: PluginPageComponentMeta[] = [
      {
        plugin_id: 'example-agent',
        component_type: 'page',
        component_name: 'CatchAllPage',
        route_path: '/plugins/example-agent/:pageName(.*)*',
        entry_file: 'CatchAllPage.vue',
      },
      {
        plugin_id: 'example-agent',
        component_type: 'page',
        component_name: 'SettingsPage',
        route_path: '/plugins/example-agent/settings',
        entry_file: 'SettingsPage.vue',
      },
      {
        plugin_id: 'example-agent',
        component_type: 'dashboard',
        component_name: 'DashboardWidget',
        route_path: '/plugins/example-agent/settings',
        entry_file: 'DashboardWidget.vue',
      },
    ]

    const selected = resolvePluginPageComponent(components, {
      pluginId: 'example-agent',
      path: '/plugins/example-agent/settings',
    })

    expect(selected?.component_name).toBe('SettingsPage')
  })

  it('rejects page components denied by permissions', () => {
    const components: PluginPageComponentMeta[] = [
      {
        plugin_id: 'sample-plugin',
        component_type: 'page',
        component_name: 'AdminOnlyPage',
        route_path: '/plugins/sample-plugin/jobs',
        required_permission: 'plugin.sample-plugin.admin',
      },
    ]
    const canAccess = vi.fn(() => false)

    const selected = resolvePluginPageComponent(components, {
      pluginId: 'sample-plugin',
      path: '/plugins/sample-plugin/jobs',
      canAccess,
    })

    expect(selected).toBeNull()
    expect(canAccess).toHaveBeenCalledWith('plugin.sample-plugin.admin', components[0])
  })
})
