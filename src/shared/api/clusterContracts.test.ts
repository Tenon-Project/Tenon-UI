import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = {
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}

vi.mock('@/shared/api/http', () => ({
  default: http,
}))

describe('cluster module api contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses backend playbook routes and HTTP verbs', async () => {
    const { playbookApi } = await import('./playbook')

    playbookApi.getTemplates()
    playbookApi.createTemplate({})
    playbookApi.updateTemplate('tpl-1', {})
    playbookApi.deleteTemplate('tpl-1')
    playbookApi.getPlaybooks()
    playbookApi.updatePlaybook('pb-1', {})
    playbookApi.deletePlaybook('pb-1')
    playbookApi.runPlaybook('pb-1', { target_group: 1 })
    playbookApi.getRun('run-1')

    expect(http.get).toHaveBeenCalledWith('/api/playbook/templates/')
    expect(http.post).toHaveBeenCalledWith('/api/playbook/templates/', {})
    expect(http.put).toHaveBeenCalledWith('/api/playbook/templates/tpl-1', {})
    expect(http.delete).toHaveBeenCalledWith('/api/playbook/templates/tpl-1')
    expect(http.get).toHaveBeenCalledWith('/api/playbook/')
    expect(http.put).toHaveBeenCalledWith('/api/playbook/pb-1', {})
    expect(http.delete).toHaveBeenCalledWith('/api/playbook/pb-1')
    expect(http.post).toHaveBeenCalledWith('/api/playbook/pb-1/run', { target_group: 1 })
    expect(http.get).toHaveBeenCalledWith('/api/playbook/runs/run-1')
  })

  it('preserves the typed playbook dry-run request and preview response', async () => {
    const { playbookApi } = await import('./playbook')
    const preview = {
      data: {
        mode: 'dry_run',
        target: { group_id: 7, group_name: 'cluster-7', node_count: 0, nodes: [] },
        steps: [],
        risk_summary: { total: 0, stored_audit_level: 'low', effective_audit_level: 'low' },
      },
    }
    http.post.mockResolvedValue(preview)

    const response = await playbookApi.runPlaybook('pb-7', {
      target_group: 7,
      variables: { release: '2026.07' },
      audit_level: 'dry_run',
    })

    expect(http.post).toHaveBeenCalledWith('/api/playbook/pb-7/run', {
      target_group: 7,
      variables: { release: '2026.07' },
      audit_level: 'dry_run',
    })
    expect(response).toBe(preview)
  })

  it('uses backend drift routes and trigger payload shape', async () => {
    const { driftApi } = await import('./drift')

    driftApi.getProfiles()
    driftApi.getOrphanedProfiles({ pageSize: 100 })
    driftApi.createProfile({ group_id: 1 })
    driftApi.updateProfile('profile-1', { enabled: false })
    driftApi.deleteProfile('profile-1')
    driftApi.getProbes('profile-1', { page: 1 })
    driftApi.createProbe('profile-1', { name: 'probe', probe_type: 'file_hash', config: { path: '/etc/hosts' } })
    driftApi.updateProbe('probe-1', { severity: 'critical' })
    driftApi.deleteProbe('probe-1')
    driftApi.requestBaseline({ probe_uuid: 'probe-1', node_uuid: 'node-1' })
    driftApi.runProfile('profile-1')
    driftApi.getRun('run-1')
    driftApi.getRuns('profile-1', { page: 2 })
    driftApi.getFindings('run-1')

    expect(http.get).toHaveBeenCalledWith('/api/drift/profiles/', { params: undefined })
    expect(http.get).toHaveBeenCalledWith('/api/drift/profiles/orphaned/', { params: { pageSize: 100 } })
    expect(http.post).toHaveBeenCalledWith('/api/drift/profiles/', { group_id: 1 })
    expect(http.post).toHaveBeenCalledWith('/api/drift/profiles/profile-1/', { enabled: false })
    expect(http.delete).toHaveBeenCalledWith('/api/drift/profiles/profile-1/')
    expect(http.get).toHaveBeenCalledWith('/api/drift/profiles/profile-1/probes/', { params: { page: 1 } })
    expect(http.post).toHaveBeenCalledWith('/api/drift/profiles/profile-1/probes/', {
      name: 'probe',
      probe_type: 'file_hash',
      config: { path: '/etc/hosts' },
    })
    expect(http.post).toHaveBeenCalledWith('/api/drift/probes/probe-1/', { severity: 'critical' })
    expect(http.delete).toHaveBeenCalledWith('/api/drift/probes/probe-1/')
    expect(http.post).toHaveBeenCalledWith('/api/drift/baseline/request/', { probe_uuid: 'probe-1', node_uuid: 'node-1' })
    expect(http.post).toHaveBeenCalledWith('/api/drift/runs/trigger/', { profile_uuid: 'profile-1' })
    expect(http.get).toHaveBeenCalledWith('/api/drift/runs/run-1/')
    expect(http.get).toHaveBeenCalledWith('/api/drift/runs/', { params: { page: 2, profile_uuid: 'profile-1' } })
    expect(http.get).toHaveBeenCalledWith('/api/drift/findings/', { params: { run_uuid: 'run-1' } })
  })
})
