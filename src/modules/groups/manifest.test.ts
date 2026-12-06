import { describe, expect, it } from 'vitest'

import { groupsModule } from './manifest'

describe('groups module workspace routes', () => {
  it('publishes one cluster workspace menu and keeps legacy URLs as redirects', () => {
    const workspace = groupsModule.routes.find((route) => route.name === 'clusterWorkspace')
    expect(workspace?.path).toBe('/node_manager/cluster/workspace')
    expect(workspace?.meta?.menu).toBeUndefined()

    const overview = (workspace?.children || []).find((route) => route.name === 'clusterWorkspaceOverview')
    expect(overview?.meta?.menu).toMatchObject({ id: 'groups.workspace' })
    expect(groupsModule.menuItems).toContainEqual(expect.objectContaining({
      id: 'groups.workspace',
      route: '/node_manager/cluster/workspace/overview',
    }))

    const childNames = (workspace?.children || []).map((route) => route.name)
    expect(childNames).toEqual(expect.arrayContaining([
      'clusterWorkspaceOverview',
      'nodeGroupEdit',
      'clusterExecution',
      'clusterTask',
      'clusterMaintenance',
      'clusterFileSend',
      'playbooks',
      'driftDetection',
      'federations',
      'clusterActions',
    ]))

    const visibleMenus = groupsModule.routes.flatMap((route) => [
      ...(route.meta?.menu ? [route] : []),
      ...(route.children || []).filter((child) => child.meta?.menu),
    ])
    expect(visibleMenus).toHaveLength(1)

    const defaultChild = (workspace?.children || []).find((route) => route.path === '')
    expect(defaultChild?.name).toBe('clusterWorkspaceDefault')
    expect(defaultChild?.redirect).toEqual({ name: 'clusterWorkspaceOverview' })

    const legacyGroupRoute = groupsModule.routes.find((route) => route.path === '/node_manager/groupEdit')
    expect(typeof legacyGroupRoute?.redirect).toBe('function')
    expect((legacyGroupRoute?.redirect as Function)({ query: { group_id: '17' } })).toEqual({
      name: 'nodeGroupEdit',
      query: { group_id: '17' },
    })
  })
})
