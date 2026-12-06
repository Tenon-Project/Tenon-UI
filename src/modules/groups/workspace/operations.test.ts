import { describe, expect, it } from 'vitest'

import {
  CLUSTER_WORKSPACE_GROUPS,
  CLUSTER_WORKSPACE_SECTIONS,
  clusterWorkspaceSectionForRoute,
} from './operations'

describe('cluster workspace operation registry', () => {
  it('declares every cluster capability once behind a stable route interface', () => {
    const ids = CLUSTER_WORKSPACE_SECTIONS.map((item) => item.id)
    const routeNames = CLUSTER_WORKSPACE_SECTIONS.map((item) => item.routeName)

    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(routeNames).size).toBe(routeNames.length)
    expect(ids).toEqual([
      'overview',
      'groups',
      'execution',
      'actions',
      'playbooks',
      'files',
      'tasks',
      'maintenance',
      'drift',
      'federations',
    ])
    expect(new Set(CLUSTER_WORKSPACE_SECTIONS.map((item) => item.group))).toEqual(
      new Set(CLUSTER_WORKSPACE_GROUPS.map((item) => item.id)),
    )
  })

  it('resolves the active section from the public route name', () => {
    expect(clusterWorkspaceSectionForRoute('clusterExecution')?.id).toBe('execution')
    expect(clusterWorkspaceSectionForRoute('clusterMaintenance')?.id).toBe('maintenance')
    expect(clusterWorkspaceSectionForRoute('unknown-route')).toBeNull()
  })
})
