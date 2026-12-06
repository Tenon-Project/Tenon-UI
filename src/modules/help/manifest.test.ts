import { describe, expect, it } from 'vitest'
import { helpModule } from './manifest'

describe('help module manifest', () => {
  it('registers one authenticated system documentation route and menu entry', () => {
    expect(helpModule.routes).toHaveLength(1)
    expect(helpModule.routes[0].path).toBe('/help')
    expect(helpModule.routes[0].meta?.requiresAuth).toBe(true)
    expect(helpModule.menuItems).toEqual([
      expect.objectContaining({ route: '/help', label: 'navigation.system.help' }),
    ])
  })
})
