import { describe, expect, it, vi } from 'vitest'
import {
  nodeListLocation,
  nodeControlLocation,
  clusterTaskLocation,
  clusterExecutionLocation,
  clusterFileSendLocation,
  clusterMaintenanceLocation,
  driftDetectionLocation,
  playbooksLocation,
  auditLocation,
  messageLocation,
  siteWatchLocation,
  canNavigate,
  navigateTo,
} from './dashboardNavigation'

vi.mock('@/shared/session/user', () => ({
  hasPermission: vi.fn((perm: any) => perm !== 'forbidden'),
}))

describe('dashboardNavigation routes and permissions', () => {
  it('generates correct location objects', () => {
    expect(nodeListLocation()).toEqual({ name: 'nodeList' })
    expect(nodeListLocation('online')).toEqual({ name: 'nodeList', query: { search: 'status:online' } })
    expect(nodeListLocation('warning')).toEqual({ name: 'nodeList', query: { search: 'status:warning' } })

    expect(nodeControlLocation('uuid-123')).toEqual({ name: 'nodeControl', hash: '#uuid-123' })
    expect(nodeControlLocation('uuid-123', 'terminal')).toEqual({
      name: 'nodeControl',
      query: { panel: 'terminal', uuid: 'uuid-123' },
    })

    expect(clusterTaskLocation()).toEqual({ name: 'clusterTask' })
    expect(clusterTaskLocation('cleanup')).toEqual({ name: 'clusterTask', query: { search: 'cleanup' } })
    expect(clusterExecutionLocation()).toEqual({ name: 'clusterExecution' })
    expect(clusterFileSendLocation()).toEqual({ name: 'clusterFileSend' })
    expect(clusterMaintenanceLocation()).toEqual({ name: 'clusterMaintenance' })
    expect(driftDetectionLocation()).toEqual({ name: 'driftDetection' })
    expect(playbooksLocation()).toEqual({ name: 'playbooks' })
    expect(auditLocation()).toEqual({ name: 'audit' })
    expect(messageLocation()).toEqual({ name: 'message' })
    expect(siteWatchLocation()).toEqual({ path: '/plugins/site_watch/page' })
  })

  it('canNavigate correctly validates against router and permissions', () => {
    const mockRouter: any = {
      resolve: (loc: any) => {
        if (loc.name === 'missingRoute') return { matched: [] }
        if (loc.name === 'forbiddenRoute') {
          return { matched: [{}], meta: { permission: 'forbidden' } }
        }
        return { matched: [{}], meta: { permission: 'viewAllNode' } }
      },
    }

    expect(canNavigate(null, { name: 'nodeList' })).toBe(false)
    expect(canNavigate(mockRouter, { name: 'missingRoute' })).toBe(false)
    expect(canNavigate(mockRouter, { name: 'forbiddenRoute' })).toBe(false)
    expect(canNavigate(mockRouter, { name: 'nodeList' })).toBe(true)
  })

  it('navigateTo performs push when navigation is allowed', () => {
    const pushMock = vi.fn().mockReturnValue(Promise.resolve())
    const mockRouter: any = {
      resolve: () => ({ matched: [{}], meta: { permission: 'allowed' } }),
      push: pushMock,
    }

    const success = navigateTo(mockRouter, { name: 'nodeList' })
    expect(success).toBe(true)
    expect(pushMock).toHaveBeenCalledWith({ name: 'nodeList' })

    const fail = navigateTo(null, { name: 'nodeList' })
    expect(fail).toBe(false)
  })
})
