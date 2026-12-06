import { describe, expect, it } from 'vitest'

import { resolvePluginPageComponent, type PluginPageComponentMeta } from '@/shared/plugin-sdk/pageResolver'
import { pluginsModule } from '@/modules/plugins/manifest'

describe('plugin dynamic page security boundaries', () => {
  it('does not impose host managePlugins permission before plugin authorization', () => {
    const pluginRoutes = pluginsModule.routes.filter(route => (
      route.name === 'pluginPage' || route.name === 'pluginDynamicPage'
    ))

    expect(pluginRoutes).toHaveLength(2)
    expect(pluginRoutes.every(route => route.meta?.permission === undefined)).toBe(true)
  })

  it('does not resolve a plugin page when the required permission is missing', () => {
    const components: PluginPageComponentMeta[] = [
      {
        plugin_id: 'example-agent',
        component_type: 'page',
        component_name: 'AgentAdminPage',
        route_path: '/plugins/example-agent/admin',
        entry_file: 'AdminPage.vue',
        required_permission: 'plugin.example-agent.admin',
      },
    ]

    const selected = resolvePluginPageComponent(components, {
      pluginId: 'example-agent',
      path: '/plugins/example-agent/admin',
      canAccess: () => false,
    })

    expect(selected).toBeNull()
  })

  it('does not resolve page metadata from a different plugin id', () => {
    const components: PluginPageComponentMeta[] = [
      {
        plugin_id: 'other-plugin',
        component_type: 'page',
        component_name: 'CrossPluginPage',
        route_path: '/plugins/example-agent/page',
        entry_file: 'CrossPluginPage.vue',
      },
    ]

    const selected = resolvePluginPageComponent(components, {
      pluginId: 'example-agent',
      path: '/plugins/example-agent/page',
      isDefaultPluginPage: true,
    })

    expect(selected).toBeNull()
  })
})
