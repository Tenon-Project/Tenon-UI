import { beforeEach, describe, expect, it, vi } from 'vitest'

const { axiosGet, axiosPost, axiosPut, axiosPatch, axiosDelete } = vi.hoisted(() => ({
  axiosGet: vi.fn(),
  axiosPost: vi.fn(),
  axiosPut: vi.fn(),
  axiosPatch: vi.fn(),
  axiosDelete: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: axiosGet,
    post: axiosPost,
    put: axiosPut,
    patch: axiosPatch,
    delete: axiosDelete,
  },
}))

import permissionApi from './permission'

describe('LP permission API client', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fetches catalog items from /api/permissions/catalog', async () => {
    axiosGet.mockResolvedValueOnce({
      data: {
        items: [
          {
            code: 'node.file.read',
            moduleId: 'node_manager',
            categoryId: 'nodes.files',
            labelKey: 'permission.node.file.read',
            descriptionKey: 'permission.node.file.read.desc',
            labelI18n: {},
            descriptionI18n: {},
            riskLevel: 'read',
            source: 'core',
          },
        ],
      },
    })

    const items = await permissionApi.getCatalog()
    expect(axiosGet).toHaveBeenCalledWith('/api/permissions/catalog')
    expect(items).toHaveLength(1)
    expect(items[0].code).toBe('node.file.read')
  })

  it('creates a group with weight, parents, and LP nodes', async () => {
    axiosPost.mockResolvedValueOnce({ data: { id: 10, key: 'ops', name: 'Ops', weight: 300 } })

    const res = await permissionApi.createGroup({
      name: 'Ops',
      key: 'ops',
      weight: 300,
      parentIds: [1],
      nodes: [{ node: 'node.*.read', value: true, contexts: {} }],
    })
    expect(axiosPost).toHaveBeenCalledWith('/api/permissions/groups', {
      name: 'Ops',
      key: 'ops',
      weight: 300,
      parentIds: [1],
      nodes: [{ node: 'node.*.read', value: true, contexts: {} }],
    })
    expect(res.key).toBe('ops')
  })

  it('sends the complete membership set including scoped and expired rows', async () => {
    axiosPut.mockResolvedValueOnce({ data: { userId: 7, groups: [], nodes: [] } })

    await permissionApi.updateUserGroups(7, [
      { groupId: 1, contexts: {}, expiresAt: null },
      { groupId: 1, contexts: { node_group: '5' }, expiresAt: '2027-01-01T00:00:00Z' },
      { groupId: 2, contexts: {}, expiresAt: '2026-01-01T00:00:00Z' },
    ])

    expect(axiosPut).toHaveBeenCalledWith('/api/permissions/users/7/groups', {
      groups: [
        { groupId: 1, contexts: {}, expiresAt: null },
        { groupId: 1, contexts: { node_group: '5' }, expiresAt: '2027-01-01T00:00:00Z' },
        { groupId: 2, contexts: {}, expiresAt: '2026-01-01T00:00:00Z' },
      ],
    })
  })

  it('sends node changes as a delta so untouched history is never resubmitted', async () => {
    axiosPut.mockResolvedValueOnce({ data: { id: 4, nodes: [] } })

    await permissionApi.updateUserNodes(7, {
      upsert: [{ node: 'node.file.read', value: true, contexts: {}, expiresAt: null, remark: '' }],
      remove: [{ id: 12 }],
    })

    expect(axiosPut).toHaveBeenCalledWith('/api/permissions/users/7/nodes', {
      upsert: [{ node: 'node.file.read', value: true, contexts: {}, expiresAt: null, remark: '' }],
      remove: [{ id: 12 }],
    })
    expect(axiosPut.mock.calls[0][1]).not.toHaveProperty('replaceAll')
  })

  it('keeps inherited link expiry when updating group parents', async () => {
    axiosPut.mockResolvedValueOnce({ data: { id: 4, parents: [] } })

    await permissionApi.updateGroupParents(4, [
      { parentId: 2, contexts: {}, expiresAt: null },
      { parentId: 3, contexts: { node_group: '5' }, expiresAt: '2027-05-01T00:00:00Z' },
    ])

    expect(axiosPut).toHaveBeenCalledWith('/api/permissions/groups/4/parents', {
      parents: [
        { parentId: 2, contexts: {}, expiresAt: null },
        { parentId: 3, contexts: { node_group: '5' }, expiresAt: '2027-05-01T00:00:00Z' },
      ],
    })
  })

  it('checks permission trace via /api/permissions/check', async () => {
    axiosPost.mockResolvedValueOnce({
      data: {
        userId: 2,
        userName: 'alice',
        allowed: true,
        code: 'node.file.read',
        value: true,
        reason: 'group',
        matchedRule: null,
        overriddenRules: [],
        queryContexts: { node_group: '3' },
      },
    })

    const trace = await permissionApi.checkPermission(2, 'node.file.read', { node_group: '3' })
    expect(axiosPost).toHaveBeenCalledWith('/api/permissions/check', {
      userId: 2,
      permission: 'node.file.read',
      contexts: { node_group: '3' },
    })
    expect(trace.allowed).toBe(true)
  })

  it('sends atomic group and user bundle updates with expectedUpdatedAt', async () => {
    axiosPut.mockResolvedValueOnce({ data: { id: 4, nodes: [], parentLinks: [] } })
    await permissionApi.updateGroupBundle(4, {
      name: 'Ops',
      parents: [{ parentId: 1, contexts: {}, expiresAt: null }],
      nodes: [{ node: 'node.view', value: true, contexts: {}, expiresAt: null, remark: '' }],
      expectedUpdatedAt: '2026-12-01T10:00:00Z',
    })
    expect(axiosPut).toHaveBeenCalledWith('/api/permissions/groups/4', {
      name: 'Ops',
      parents: [{ parentId: 1, contexts: {}, expiresAt: null }],
      nodes: [{ node: 'node.view', value: true, contexts: {}, expiresAt: null, remark: '' }],
      expectedUpdatedAt: '2026-12-01T10:00:00Z',
    })

    axiosPut.mockResolvedValueOnce({ data: { userId: 7, groups: [], nodes: [] } })
    await permissionApi.updateUserBundle(7, {
      groups: [{ groupId: 1, contexts: { node_group: '3' }, expiresAt: '2026-01-01T00:00:00Z' }],
      nodes: [{ node: 'node.file.read', value: true, contexts: {}, expiresAt: null, remark: '' }],
    })
    expect(axiosPut).toHaveBeenLastCalledWith('/api/permissions/users/7', {
      groups: [{ groupId: 1, contexts: { node_group: '3' }, expiresAt: '2026-01-01T00:00:00Z' }],
      nodes: [{ node: 'node.file.read', value: true, contexts: {}, expiresAt: null, remark: '' }],
    })
  })
})
