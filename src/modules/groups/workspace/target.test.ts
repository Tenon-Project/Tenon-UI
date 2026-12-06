import { describe, expect, it } from 'vitest'

import { clusterGroupIdFromQuery, clusterWorkspaceQuery, selectWorkspaceGroup } from './target'

describe('cluster workspace target helpers', () => {
  it('accepts only one positive safe group id from the URL', () => {
    expect(clusterGroupIdFromQuery({ group_id: '42' })).toBe(42)
    expect(clusterGroupIdFromQuery({ group_id: ['7', '8'] })).toBe(7)
    expect(clusterGroupIdFromQuery({ group_id: '0' })).toBeNull()
    expect(clusterGroupIdFromQuery({ group_id: '1e2' })).toBeNull()
    expect(clusterGroupIdFromQuery({ group_id: '1 OR 1=1' })).toBeNull()
  })

  it('uses a requested visible group before the fallback', () => {
    const groups = [{ value: 2 }, { value: 7 }]
    expect(selectWorkspaceGroup(groups, 7, null)).toBe(7)
    expect(selectWorkspaceGroup(groups, 9, 2)).toBe(2)
    expect(selectWorkspaceGroup(groups, 9, null)).toBe(2)
    expect(selectWorkspaceGroup([], 7, null)).toBeNull()
  })

  it('keeps the target while dropping stale feature-specific query state', () => {
    expect(clusterWorkspaceQuery(7)).toEqual({ group_id: '7' })
    expect(clusterWorkspaceQuery(null, { uuid: 'run-1' })).toEqual({ uuid: 'run-1' })
    expect(clusterWorkspaceQuery(7, { uuid: 'run-1', empty: '' })).toEqual({ group_id: '7', uuid: 'run-1' })
  })
})
