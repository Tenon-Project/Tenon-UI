import { describe, expect, it } from 'vitest'

import { pluginsModule } from './manifest'

describe('plugins module manifest', () => {
  it('registers devtools before dynamic plugin page routes', () => {
    const routePaths = pluginsModule.routes.map((route) => route.path)

    expect(routePaths).toContain('/plugins/devtools')
    expect(routePaths.indexOf('/plugins/devtools')).toBeLessThan(routePaths.indexOf('/plugins/:pluginId/page'))
  })

  it('keeps devtools routed but out of the sidebar menu', () => {
    const route = pluginsModule.routes.find((item) => item.name === 'pluginDevtools')
    const menu = pluginsModule.menuItems?.find((item) => item.id === 'admin.pluginDevtools')

    expect(route?.meta?.titleKey).toBe('routes.pluginDevtools')
    expect(route?.meta?.menu).toBeUndefined()
    expect(menu).toBeUndefined()
    expect(pluginsModule.permissions).toContain('plugin.develop')
  })

  it('delegates dynamic page authorization to plugin-declared permissions', () => {
    const defaultPage = pluginsModule.routes.find((item) => item.name === 'pluginPage')
    const dynamicPage = pluginsModule.routes.find((item) => item.name === 'pluginDynamicPage')

    expect(defaultPage?.meta?.permission).toBeUndefined()
    expect(dynamicPage?.meta?.permission).toBeUndefined()
    expect(dynamicPage?.meta?.pluginPage).toBe(true)
  })
})
