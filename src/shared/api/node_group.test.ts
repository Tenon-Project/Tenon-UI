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

describe('node group api contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('posts dynamic rule previews without persisting the rule', async () => {
    const nodeGroupApi = await import('./node_group')
    const expression = { all: [{ key: 'system', op: '=', value: 'Linux' }] }

    nodeGroupApi.default.previewGroupRule(7, expression)

    expect(http.post).toHaveBeenCalledWith('/api/groups/7/rule/preview', { expression })
  })

  it('posts manual dynamic rule resolution to the backend route', async () => {
    const nodeGroupApi = await import('./node_group')

    nodeGroupApi.default.resolveGroupRule(7)

    expect(http.post).toHaveBeenCalledWith('/api/groups/7/rule/resolve', {})
  })

  it('gets group tags from the backend route', async () => {
    const nodeGroupApi = await import('./node_group')

    nodeGroupApi.default.getGroupTags(7)

    expect(http.get).toHaveBeenCalledWith('/api/groups/7/tags')
  })

  it('gets the permission-scoped workspace overview from its dedicated route', async () => {
    const nodeGroupApi = await import('./node_group')

    nodeGroupApi.default.getWorkspaceOverview()

    expect(http.get).toHaveBeenCalledWith('/api/groups/overview')
  })

  it('saves dynamic rules with the backend kind contract', async () => {
    const nodeGroupApi = await import('./node_group')
    const expression = { all: [{ key: 'hostname', op: 'starts_with', value: 'web' }] }

    nodeGroupApi.default.setGroupRule(7, { kind: 'dynamic', expression })

    expect(http.put).toHaveBeenCalledWith('/api/groups/7/rule', { kind: 'dynamic', expression })
  })
})
