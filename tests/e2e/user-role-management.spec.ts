import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { apiData, loginThroughUi } from './support/auth'

const SCREENSHOT_DIR = process.env.CAPTURE_SCREENSHOTS_DIR || ''

async function snap(page: Page, filename: string): Promise<void> {
  if (!SCREENSHOT_DIR) return
  mkdirSync(SCREENSHOT_DIR, { recursive: true })
  await page.waitForTimeout(420)
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter((a) => {
      const timing = a.effect?.getComputedTiming?.()
      return timing && Number.isFinite(timing.iterations)
    })
    await Promise.race([
      Promise.allSettled(finite.map((a) => a.finished)),
      new Promise((resolve) => setTimeout(resolve, 500)),
    ])
  })
  await page.screenshot({ path: join(SCREENSHOT_DIR, filename), fullPage: false })
}

const ADMIN_USER = {
  id: 1,
  userName: 'admin',
  realName: '系统管理员',
  email: 'admin@tenon.local',
  permissions: ['*'],
  isSuperuser: true,
  enable2FA: false,
}

const CATALOG_ITEMS = [
  {
    code: 'node.view',
    moduleId: 'node_manager',
    categoryId: 'nodes',
    labelKey: 'permission.node.view',
    descriptionKey: 'permission.node.view.desc',
    labelI18n: {},
    descriptionI18n: {},
    riskLevel: 'read',
    source: 'core',
  },
  {
    code: 'node.file.write',
    moduleId: 'node_manager',
    categoryId: 'nodes',
    labelKey: 'permission.node.file.write',
    descriptionKey: 'permission.node.file.write.desc',
    labelI18n: {},
    descriptionI18n: {},
    riskLevel: 'write',
    source: 'core',
  },
  {
    code: 'node.terminal.connect',
    moduleId: 'node_manager',
    categoryId: 'nodes',
    labelKey: 'permission.node.terminal.connect',
    descriptionKey: 'permission.node.terminal.connect.desc',
    labelI18n: {},
    descriptionI18n: {},
    riskLevel: 'admin',
    source: 'core',
  },
  {
    code: 'node.power.reboot',
    moduleId: 'node_manager',
    categoryId: 'nodes',
    labelKey: 'permission.node.power.reboot',
    descriptionKey: 'permission.node.power.reboot.desc',
    labelI18n: {},
    descriptionI18n: {},
    riskLevel: 'danger',
    source: 'core',
  },
  {
    code: 'user.read',
    moduleId: 'user_manager',
    categoryId: 'users',
    labelKey: 'permission.user.read',
    descriptionKey: 'permission.user.read.desc',
    labelI18n: {},
    descriptionI18n: {},
    riskLevel: 'read',
    source: 'core',
  },
  {
    code: 'user.manage',
    moduleId: 'user_manager',
    categoryId: 'users',
    labelKey: 'permission.user.manage',
    descriptionKey: 'permission.user.manage.desc',
    labelI18n: {},
    descriptionI18n: {},
    riskLevel: 'admin',
    source: 'core',
  },
  {
    code: 'audit.read',
    moduleId: 'audit',
    categoryId: 'audit',
    labelKey: 'permission.audit.read',
    descriptionKey: 'permission.audit.read.desc',
    labelI18n: {},
    descriptionI18n: {},
    riskLevel: 'read',
    source: 'core',
  },
]

const PRESETS = [
  {
    key: 'node_ops',
    moduleId: 'permission_manager',
    title: 'permissionManagement.presets.nodeOps',
    description: 'permissionManagement.presets.nodeOpsDesc',
    icon: 'mdi-server-security',
    codes: ['node.view', 'node.file.write'],
    nodes: [
      { node: 'node.view', value: true },
      { node: 'node.file.write', value: true },
    ],
    source: 'core',
    order: 1,
  },
  {
    key: 'security_auditor',
    moduleId: 'permission_manager',
    title: 'permissionManagement.presets.securityAuditor',
    description: 'permissionManagement.presets.securityAuditorDesc',
    icon: 'mdi-shield-search',
    codes: ['audit.read', 'user.read'],
    nodes: [
      { node: 'audit.read', value: true },
      { node: 'user.read', value: true },
    ],
    source: 'core',
    order: 2,
  },
]

interface MockState {
  users: Array<Record<string, unknown>>
  groups: Array<Record<string, unknown>>
  tracks: Array<Record<string, unknown>>
  resetRequests: Array<Record<string, unknown>>
  lastCreatePayload: Record<string, unknown> | null
  lastDeleteGroupPayload: Record<string, unknown> | null
}

function createInitialState(): MockState {
  return {
    lastCreatePayload: null,
    lastDeleteGroupPayload: null,
    groups: [
      {
        id: 1,
        key: 'super_admin',
        name: '超级管理员',
        description: '拥有系统全部管理与安全权限，不可修改或删除',
        weight: 1000,
        badgeColor: 'error',
        builtin: true,
        disable: false,
        creator: null,
        updatedAt: '2026-12-20T09:00:00Z',
        revision: 1,
        memberCount: 1,
        nodeCount: 1,
        parents: [],
      },
      {
        id: 2,
        key: 'admin',
        name: '平台管理员',
        description: '负责日常节点、集群、用户与审计管理',
        weight: 500,
        badgeColor: 'warning',
        builtin: true,
        disable: false,
        creator: null,
        updatedAt: '2026-12-22T11:30:00Z',
        revision: 3,
        memberCount: 1,
        nodeCount: 5,
        parents: ['operator'],
      },
      {
        id: 3,
        key: 'operator',
        name: '运维工程师',
        description: '可执行节点文件、终端与常规运维任务',
        weight: 300,
        badgeColor: 'info',
        builtin: true,
        disable: false,
        creator: null,
        updatedAt: '2026-12-24T15:10:00Z',
        revision: 2,
        memberCount: 2,
        nodeCount: 3,
        parents: ['user'],
      },
      {
        id: 4,
        key: 'user',
        name: '普通用户',
        description: '基础只读访问权限，适合团队新成员',
        weight: 100,
        badgeColor: 'primary',
        builtin: true,
        disable: false,
        creator: null,
        updatedAt: '2026-12-18T08:00:00Z',
        revision: 1,
        memberCount: 1,
        nodeCount: 1,
        parents: [],
      },
      {
        id: 5,
        key: 'gpu_auditor',
        name: '安全审计员',
        description: '仅允许查看审计日志与节点监控指标，无变更权限',
        weight: 150,
        badgeColor: 'success',
        builtin: false,
        disable: false,
        creator: 'admin',
        updatedAt: '2026-12-26T16:40:00Z',
        revision: 2,
        memberCount: 0,
        nodeCount: 2,
        parents: [],
      },
    ],
    users: [
      {
        id: 1,
        userName: 'admin',
        realName: '系统管理员',
        email: 'admin@tenon.local',
        phone: '+8613800138000',
        createdAt: '2026-10-01T08:00:00Z',
        lastLoginTime: '2026-12-27T09:15:00Z',
        lastLoginIP: '10.0.0.10',
        groups: [{ id: 1, key: 'super_admin', name: '超级管理员', weight: 1000, badgeColor: 'error' }],
        groupIds: [1],
        primaryGroupName: '超级管理员',
        disable: false,
        isNewUser: false,
        enable2FA: true,
        twoFactorMethodNames: ['TOTP'],
        maxLoginDevices: 5,
      },
      {
        id: 2,
        userName: 'chen_ops',
        realName: '陈明远',
        email: 'chen.ops@tenon.local',
        phone: '+8613912345678',
        createdAt: '2026-11-12T10:20:00Z',
        lastLoginTime: '2026-12-27T08:40:00Z',
        lastLoginIP: '192.168.10.24',
        groups: [
          { id: 3, key: 'operator', name: '运维工程师', weight: 300, badgeColor: 'info' },
          { id: 5, key: 'gpu_auditor', name: '安全审计员', weight: 150, badgeColor: 'success' },
        ],
        groupIds: [3, 5],
        primaryGroupName: '运维工程师',
        disable: false,
        isNewUser: false,
        enable2FA: true,
        twoFactorMethodNames: ['TOTP'],
        maxLoginDevices: 3,
      },
      {
        id: 3,
        userName: 'lin_dev',
        realName: '林清雅',
        email: 'lin.dev@tenon.local',
        phone: null,
        createdAt: '2026-12-15T14:00:00Z',
        lastLoginTime: '2026-12-26T21:10:00Z',
        lastLoginIP: '192.168.10.88',
        groups: [{ id: 4, key: 'user', name: '普通用户', weight: 100, badgeColor: 'primary' }],
        groupIds: [4],
        primaryGroupName: '普通用户',
        disable: false,
        isNewUser: true,
        enable2FA: false,
        twoFactorMethodNames: [],
        maxLoginDevices: 3,
      },
      {
        id: 4,
        userName: 'former_intern',
        realName: '周临时',
        email: 'intern@tenon.local',
        phone: null,
        createdAt: '2026-09-03T09:00:00Z',
        lastLoginTime: null,
        lastLoginIP: null,
        groups: [{ id: 4, key: 'user', name: '普通用户', weight: 100, badgeColor: 'primary' }],
        groupIds: [4],
        primaryGroupName: '普通用户',
        disable: true,
        isNewUser: false,
        enable2FA: false,
        twoFactorMethodNames: [],
        maxLoginDevices: 1,
      },
    ],
    tracks: [
      {
        id: 1,
        key: 'default_staff',
        name: '默认成员晋升轨道',
        description: '按团队职责从普通用户逐步晋升至运维与平台管理员',
        builtin: true,
        steps: [
          { order: 1, groupId: 4, groupKey: 'user', groupName: '普通用户', weight: 100, badgeColor: 'primary' },
          { order: 2, groupId: 3, groupKey: 'operator', groupName: '运维工程师', weight: 300, badgeColor: 'info' },
          { order: 3, groupId: 2, groupKey: 'admin', groupName: '平台管理员', weight: 500, badgeColor: 'warning' },
        ],
      },
    ],
    resetRequests: [
      {
        id: '8d9e0bf6-9441-47dd-8ca8-e571f0b22897',
        userId: 3,
        userName: 'lin_dev',
        realName: '林清雅',
        email: 'lin.dev@tenon.local',
        requestIp: '192.168.10.88',
        status: 'pending',
        createdAt: '2026-12-27T09:00:00Z',
        expiresAt: '2026-12-28T09:00:00Z',
      },
    ],
  }
}

async function setupApiMocks(page: Page, state: MockState): Promise<void> {
  await page.route('**/api/groups/**', route => {
    return route.fulfill(apiData({
      list: [
        { id: 10, name: '北京 GPU 生产集群', description: '核心训练集群' },
        { id: 11, name: '上海边缘推理集群', description: '边缘推理节点组' },
      ],
      maxPage: 1,
      currentPage: 1,
    }))
  })

  await page.route('**/api/nodes/base-list**', route => {
    return route.fulfill(apiData({
      list: [
        { uuid: 'node-gpu-01', name: 'gpu-node-01', group: true },
        { uuid: 'node-edge-02', name: 'edge-node-02', group: false },
      ],
      maxPage: 1,
      currentPage: 1,
    }))
  })

  await page.route('**/api/users/password-reset-requests**', route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/approve') || url.pathname.endsWith('/reject')) {
      const id = url.pathname.split('/').slice(-2, -1)[0]
      state.resetRequests = state.resetRequests.filter((r) => r.id !== id)
      return route.fulfill(apiData({}))
    }
    return route.fulfill(apiData({
      total: state.resetRequests.length,
      maxPage: 1,
      currentPage: 1,
      list: state.resetRequests,
    }))
  })

  await page.route(/\/api\/users\/\d+\/cascade-preview/, route => {
    return route.fulfill(apiData({
      user_id: 2,
      user_name: 'chen_ops',
      sessions: 2,
      ws_connections: 1,
      drift_profiles: 2,
      scheduled_tasks: 1,
      cascade: {
        audit_logs: 42,
        messages: 6,
        login_devices: 2,
        recovery_codes: 8,
      },
    }))
  })

  await page.route(/\/api\/users\/\d+\/reset-2fa/, route => {
    const uid = Number(route.request().url().match(/\/api\/users\/(\d+)/)?.[1])
    const target = state.users.find((u) => u.id === uid)
    if (target) {
      target.enable2FA = false
      target.twoFactorMethodNames = []
    }
    return route.fulfill(apiData({}))
  })

  await page.route(/\/api\/users\/(\d+)$/, async route => {
    const uid = Number(route.request().url().match(/\/api\/users\/(\d+)$/)?.[1])
    const method = route.request().method()
    const target = state.users.find((u) => u.id === uid)
    if (method === 'GET') {
      return route.fulfill(apiData(target || {}))
    }
    if (method === 'PUT') {
      const body = route.request().postDataJSON() as { data?: Record<string, unknown> }
      if (target && body?.data) {
        Object.assign(target, body.data)
      }
      return route.fulfill(apiData(target || {}))
    }
    if (method === 'DELETE') {
      state.users = state.users.filter((u) => u.id !== uid)
      return route.fulfill(apiData({}))
    }
    return route.fulfill(apiData({}))
  })

  await page.route(/\/api\/users\/(\?.*)?$/, async route => {
    const method = route.request().method()
    if (method === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>
      state.lastCreatePayload = body
      const groupIds = Array.isArray(body.groupIds) ? body.groupIds.map(Number) : [4]
      const assigned = state.groups.filter((g) => groupIds.includes(Number(g.id)))
      const created = {
        id: Math.max(...state.users.map((u) => Number(u.id))) + 1,
        userName: body.userName,
        realName: body.realName || null,
        email: body.email || null,
        phone: body.phone || null,
        createdAt: '2026-12-27T10:30:00Z',
        lastLoginTime: null,
        lastLoginIP: null,
        groups: assigned.map((g) => ({ id: g.id, key: g.key, name: g.name, weight: g.weight, badgeColor: g.badgeColor })),
        groupIds,
        primaryGroupName: assigned[0]?.name || null,
        disable: Boolean(body.disable),
        isNewUser: true,
        enable2FA: false,
        twoFactorMethodNames: [],
        maxLoginDevices: Number(body.maxLoginDevices || 3),
      }
      state.users.push(created)
      return route.fulfill(apiData(created))
    }

    const url = new URL(route.request().url())
    const search = (url.searchParams.get('search') || '').trim().toLowerCase()
    const status = url.searchParams.get('status') || 'all'
    const groupId = Number(url.searchParams.get('groupId') || 0)
    let list = [...state.users]
    if (search) {
      list = list.filter((u) =>
        `${u.userName || ''} ${u.realName || ''} ${u.email || ''} ${u.phone || ''}`.toLowerCase().includes(search),
      )
    }
    if (status === 'enabled') list = list.filter((u) => !u.disable)
    if (status === 'disabled') list = list.filter((u) => Boolean(u.disable))
    if (groupId > 0) {
      list = list.filter((u) => Array.isArray(u.groupIds) && u.groupIds.includes(groupId))
    }
    return route.fulfill(apiData({
      total: list.length,
      maxPage: Math.max(1, Math.ceil(list.length / 20)),
      currentPage: 1,
      list,
    }))
  })

  await page.route('**/api/permissions/catalog**', route => route.fulfill(apiData({ items: CATALOG_ITEMS })))
  await page.route('**/api/permissions/presets**', route => route.fulfill(apiData(PRESETS)))
  await page.route('**/api/permissions/contexts**', route => route.fulfill(apiData({ items: [] })))

  await page.route(/\/api\/permissions\/users\/(\d+)/, async route => {
    const uid = Number(route.request().url().match(/\/api\/permissions\/users\/(\d+)/)?.[1])
    const user = state.users.find((u) => u.id === uid) || state.users[0]
    if (route.request().method() === 'PUT') {
      return route.fulfill(apiData({
        userId: user.id,
        userName: user.userName,
        realName: user.realName,
        isSuperuser: user.id === 1,
        maxWeight: 300,
        revision: 3,
        groups: [],
        nodes: [],
        effectivePermissions: {},
      }))
    }
    return route.fulfill(apiData({
      userId: user.id,
      userName: user.userName,
      realName: user.realName,
      isSuperuser: user.id === 1,
      maxWeight: 300,
      revision: 2,
      groups: [
        {
          groupId: 3,
          groupKey: 'operator',
          groupName: '运维工程师',
          badgeColor: 'info',
          contexts: {},
          expiresAt: null,
        },
        {
          groupId: 5,
          groupKey: 'gpu_auditor',
          groupName: '安全审计员',
          badgeColor: 'success',
          contexts: { node_group: '10' },
          expiresAt: '2027-01-15T12:00:00Z',
        },
      ],
      nodes: [
        {
          id: 1,
          node: 'node.power.reboot',
          value: false,
          contexts: { node_group: '10' },
          expiresAt: null,
          remark: '生产集群禁止直接重启',
        },
      ],
      effectivePermissions: {
        'node.view': { allowed: true, value: true, reason: 'group', sourceGroupKey: 'operator', sourceGroupName: '运维工程师', matchedNode: 'node.view', weight: 300, inheritanceChain: ['operator'] },
        'node.file.write': { allowed: true, value: true, reason: 'group', sourceGroupKey: 'operator', sourceGroupName: '运维工程师', matchedNode: 'node.file.write', weight: 300, inheritanceChain: ['operator'] },
        'audit.read': { allowed: true, value: true, reason: 'group', sourceGroupKey: 'gpu_auditor', sourceGroupName: '安全审计员', matchedNode: 'audit.read', weight: 150, inheritanceChain: ['gpu_auditor'] },
      },
    }))
  })

  await page.route(/\/api\/permissions\/groups\/(\d+)$/, async route => {
    const gid = Number(route.request().url().match(/\/api\/permissions\/groups\/(\d+)$/)?.[1])
    const method = route.request().method()
    const grp = state.groups.find((g) => g.id === gid) || state.groups[2]
    if (method === 'DELETE') {
      state.lastDeleteGroupPayload = route.request().postDataJSON() as Record<string, unknown>
      state.groups = state.groups.filter((g) => g.id !== gid)
      return route.fulfill(apiData({}))
    }
    if (method === 'PUT' || method === 'PATCH') {
      const body = route.request().postDataJSON() as Record<string, unknown>
      Object.assign(grp, body)
      return route.fulfill(apiData(grp))
    }
    const members = state.users
      .filter((u) => Array.isArray(u.groupIds) && u.groupIds.includes(Number(grp.id)))
      .map((u) => ({
        id: u.id,
        userName: u.userName,
        realName: u.realName,
        email: u.email,
        disable: u.disable,
        contexts: {},
        expiresAt: null,
      }))
    return route.fulfill(apiData({
      ...grp,
      parentLinks: grp.key === 'operator'
        ? [{ id: 1, parentId: 4, parentKey: 'user', parentName: '普通用户', parentWeight: 100, contexts: {}, expiresAt: null }]
        : [],
      nodes: [
        { id: 1, node: 'node.view', value: true, contexts: {}, expiresAt: null, remark: '' },
        { id: 2, node: 'node.file.write', value: true, contexts: {}, expiresAt: null, remark: '' },
        { id: 3, node: 'node.power.reboot', value: false, contexts: { node_group: '10' }, expiresAt: null, remark: '生产保护' },
      ],
      members,
      effectivePermissions: {
        'node.view': { allowed: true, value: true, reason: 'group', sourceGroupKey: grp.key, sourceGroupName: grp.name, matchedNode: 'node.view', weight: grp.weight, inheritanceChain: [grp.key] },
        'node.file.write': { allowed: true, value: true, reason: 'group', sourceGroupKey: grp.key, sourceGroupName: grp.name, matchedNode: 'node.file.write', weight: grp.weight, inheritanceChain: [grp.key] },
        'audit.read': { allowed: true, value: true, reason: 'group', sourceGroupKey: 'user', sourceGroupName: '普通用户', matchedNode: 'audit.read', weight: 100, inheritanceChain: [grp.key, 'user'] },
      },
    }))
  })

  await page.route(/\/api\/permissions\/groups(\?.*)?$/, async route => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>
      const created = {
        id: Math.max(...state.groups.map((g) => Number(g.id))) + 1,
        key: body.key || 'custom_role',
        name: body.name,
        description: body.description || '',
        weight: Number(body.weight ?? 100),
        badgeColor: body.badgeColor || 'primary',
        builtin: false,
        disable: Boolean(body.disable),
        creator: 'admin',
        updatedAt: '2026-12-27T10:35:00Z',
        revision: 1,
        memberCount: 0,
        nodeCount: Array.isArray(body.nodes) ? body.nodes.length : 0,
        parents: [],
      }
      state.groups.push(created)
      return route.fulfill(apiData(created))
    }
    const url = new URL(route.request().url())
    const search = (url.searchParams.get('search') || '').trim().toLowerCase()
    const status = url.searchParams.get('status') || 'all'
    const builtin = url.searchParams.get('builtin') || 'all'
    let list = [...state.groups]
    if (search) {
      list = list.filter((g) =>
        `${g.name || ''} ${g.key || ''} ${g.description || ''}`.toLowerCase().includes(search),
      )
    }
    if (status === 'enabled') list = list.filter((g) => !g.disable)
    if (status === 'disabled') list = list.filter((g) => Boolean(g.disable))
    if (builtin === 'builtin') list = list.filter((g) => Boolean(g.builtin))
    if (builtin === 'custom') list = list.filter((g) => !g.builtin)
    return route.fulfill(apiData({
      total: list.length,
      maxPage: 1,
      currentPage: 1,
      list,
    }))
  })

  await page.route('**/api/permissions/tracks**', async route => {
    if (route.request().method() === 'GET') {
      return route.fulfill(apiData({ items: state.tracks }))
    }
    return route.fulfill(apiData({}))
  })

  await page.route('**/api/permissions/check', async route => {
    const body = route.request().postDataJSON() as { userId: number; permission: string; contexts?: Record<string, string> }
    const user = state.users.find((u) => u.id === body.userId)
    return route.fulfill(apiData({
      userId: body.userId,
      userName: user?.userName || 'chen_ops',
      allowed: body.permission !== 'node.power.reboot',
      code: body.permission,
      value: body.permission !== 'node.power.reboot',
      reason: 'group',
      matchedRule: {
        node: body.permission,
        value: body.permission !== 'node.power.reboot',
        sourceType: 'group',
        sourceGroupKey: 'operator',
        sourceGroupName: '运维工程师',
        weight: 300,
        depth: 0,
        inheritanceChain: ['operator', 'user'],
        contexts: body.contexts || {},
        nodeSpecificity: 1000,
        contextSpecificity: 0,
      },
      overriddenRules: [
        {
          node: 'node.*',
          value: true,
          sourceType: 'group',
          sourceGroupKey: 'user',
          sourceGroupName: '普通用户',
          weight: 100,
          depth: 1,
          inheritanceChain: ['operator', 'user'],
          contexts: {},
          nodeSpecificity: 110,
          contextSpecificity: 0,
        },
      ],
      queryContexts: body.contexts || {},
    }))
  })
}

test.describe('用户管理与角色管理全流程与视觉验收', () => {
  test('用户管理：列表、筛选、详情抽屉、新增、编辑资料、重置密码、权限弹窗、禁用与删除及暗色/移动端', async ({ page }) => {
    const consoleErrors: string[] = []
    page.on('pageerror', (err) => consoleErrors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })

    const state = createInitialState()
    await page.setViewportSize({ width: 1440, height: 900 })
    await loginThroughUi(page, { user: ADMIN_USER, redirectTo: '/admin/users' })
    await setupApiMocks(page, state)

    await page.goto('/admin/users')
    await expect(page.getByText('chen_ops')).toBeVisible()
    await expect(page.getByText('陈明远')).toBeVisible()
    await expect(page.getByText('运维工程师')).toBeVisible()
    await expect(page.getByText('TOTP').first()).toBeVisible()
    await snap(page, '01-users-desktop-light.png')

    // 0. Verify search input clearable (X) works without null.trim() error
    await page.locator('#searchUser').fill('chen')
    await expect(page.getByText('lin_dev')).toHaveCount(0)
    await page.locator('.user-filter-bar__search .v-field__clearable button, .user-filter-bar__search .v-field__clearable i').first().click()
    await expect(page.locator('#searchUser')).toHaveValue('')
    await expect(page.getByText('lin_dev')).toBeVisible()

    // 1. Open User Detail Drawer (both scoped membership and scoped override show localized context chips)
    await page.getByRole('button', { name: /详情.*chen_ops/ }).first().click()
    await expect(page.getByText('账户概览')).toBeVisible()
    await expect(page.getByText('节点组: 北京 GPU 生产集群')).toHaveCount(2)
    await snap(page, '02-user-detail-drawer.png')
    await page.locator('.user-detail-drawer button[aria-label="关闭"]').click()

    // 2. Open New User Dialog, generate password, verify groupIds submission
    const activeDialog = page.locator('.v-dialog.v-overlay--active')
    await page.locator('#addUser').click()
    await expect(activeDialog.getByText('基本身份')).toBeVisible()
    await activeDialog.getByRole('button', { name: '生成强密码' }).click()
    await expect(activeDialog.getByText('强度：强')).toBeVisible()
    await snap(page, '03-new-user-dialog.png')
    await activeDialog.locator('[data-field="userName"] input').fill('zhang_sre')
    await activeDialog.locator('[data-field="realName"] input').fill('张思远')
    await activeDialog.locator('[data-field="email"] input').fill('zhang.sre@tenon.local')
    await activeDialog.locator('button[form="new-user-form"]').click()
    await expect(activeDialog).toHaveCount(0)
    await expect(page.getByText('zhang_sre')).toBeVisible()
    expect(state.lastCreatePayload).toBeTruthy()
    expect(Array.isArray(state.lastCreatePayload?.groupIds)).toBe(true)

    // 3. Open Edit Profile Dialog
    await page.getByRole('button', { name: '编辑 chen_ops' }).click()
    await expect(activeDialog.getByText('编辑用户资料')).toBeVisible()
    await snap(page, '04-edit-user-dialog.png')
    await activeDialog.getByRole('button', { name: '取消', exact: true }).click()
    await expect(activeDialog).toHaveCount(0)

    // 4. Open More Menu -> Reset Password Dialog
    await page.getByRole('button', { name: '更多操作 chen_ops' }).click()
    await page.locator('.v-overlay--active .v-list-item', { hasText: '重置密码' }).click()
    await expect(activeDialog.getByText('重置密码后，该用户当前所有活跃登录会话将立即失效并需重新登录。')).toBeVisible()
    await activeDialog.getByRole('button', { name: '生成强密码' }).click()
    await snap(page, '05-reset-password-dialog.png')
    await activeDialog.getByRole('button', { name: '取消', exact: true }).click()
    await expect(activeDialog).toHaveCount(0)

    // 5. Open More Menu -> Manage Roles & Permissions Dialog (Simple & Pro)
    await page.getByRole('button', { name: '更多操作 chen_ops' }).click()
    await page.locator('.v-overlay--active .v-list-item', { hasText: '分配角色与权限' }).click()
    await expect(activeDialog.getByText('修改用户角色')).toBeVisible()
    await snap(page, '06-edit-user-permission-simple.png')
    await activeDialog.getByRole('button', { name: '专业模式', exact: true }).click()
    await expect(activeDialog.getByText('节点组: 北京 GPU 生产集群')).toBeVisible()
    await snap(page, '07-edit-user-permission-pro.png')
    await activeDialog.getByRole('button', { name: '简易模式', exact: true }).click()
    await activeDialog.getByRole('button', { name: '取消', exact: true }).click()
    await expect(activeDialog).toHaveCount(0)

    // 6. Open Disable User Dialog -> verify cascade preview & drift recipient picker
    await page.getByRole('button', { name: '更多操作 chen_ops' }).click()
    await page.locator('.v-overlay--active .v-list-item', { hasText: '禁用账号' }).click()
    await expect(activeDialog.getByRole('combobox', { name: '配置核查规则移交对象' })).toBeVisible()
    await snap(page, '08-disable-user-dialog.png')
    await activeDialog.getByRole('button', { name: '取消', exact: true }).click()
    await expect(activeDialog).toHaveCount(0)

    // 7. Open Delete User Dialog -> verify cascade & username confirmation
    await page.getByRole('button', { name: '更多操作 chen_ops' }).click()
    await page.locator('.v-overlay--active .v-list-item', { hasText: '删除用户' }).click()
    await expect(activeDialog.getByText('此操作不可撤销')).toBeVisible()
    await snap(page, '09-delete-user-dialog.png')
    await activeDialog.getByRole('button', { name: '取消', exact: true }).click()
    await expect(activeDialog).toHaveCount(0)

    // 8. Password Reset Requests Tab
    await page.getByRole('tab', { name: /密码重置请求/ }).click()
    await expect(page.getByRole('cell', { name: '192.168.10.88', exact: true })).toBeVisible()
    await snap(page, '10-password-reset-requests.png')

    // 9. Switch back to Users tab, test Dark Mode
    await page.getByRole('tab', { name: /用户列表/ }).click()
    await page.evaluate(() => {
      window.localStorage.setItem('tenon-theme-preference', 'dark')
    })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.reload()
    await expect(page.getByText('chen_ops')).toBeVisible()
    await snap(page, '11-users-desktop-dark.png')

    // 10. Mobile viewport check (390x844)
    await page.emulateMedia({ colorScheme: 'light' })
    await page.evaluate(() => {
      window.localStorage.setItem('tenon-theme-preference', 'light')
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    await expect(page.getByText('chen_ops')).toBeVisible()
    await snap(page, '12-users-mobile.png')

    expect(consoleErrors).toEqual([])
  })

  test('角色与权限管理：简易/专业模式、详情抽屉、角色编辑器、晋升轨道与权限排查器及暗色/移动端', async ({ page }) => {
    const consoleErrors: string[] = []
    page.on('pageerror', (err) => consoleErrors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })

    const state = createInitialState()
    await page.setViewportSize({ width: 1440, height: 900 })
    await loginThroughUi(page, { user: ADMIN_USER, redirectTo: '/admin/permission' })
    await setupApiMocks(page, state)

    await page.evaluate(() => window.localStorage.setItem('sm_permission_editor_mode', 'simple'))
    await page.goto('/admin/permission')
    await expect(page.getByText('运维工程师')).toBeVisible()
    await expect(page.getByText('安全审计员')).toBeVisible()
    await snap(page, '13-roles-simple-light.png')

    // 0. Verify role search clearable (X) works without null.trim() error
    await page.locator('#searchGroup').fill('安全审计')
    await expect(page.locator('tbody tr', { hasText: '运维工程师' })).toHaveCount(0)
    await page.locator('.role-filter-bar__search .v-field__clearable button, .role-filter-bar__search .v-field__clearable i').first().click()
    await expect(page.locator('#searchGroup')).toHaveValue('')
    await expect(page.locator('tbody tr', { hasText: '运维工程师' })).toBeVisible()

    // 1. Role Detail Drawer
    await page.getByRole('button', { name: /详情.*运维工程师/ }).first().click()
    await expect(page.getByText('成员列表')).toBeVisible()
    await expect(page.getByText('生效权限概览')).toBeVisible()
    await snap(page, '14-role-detail-drawer.png')
    await page.locator('.role-detail-drawer button[aria-label="关闭"]').click()

    // 2. Role Editor Dialog (Simple Mode)
    const activeDialog = page.locator('.v-dialog.v-overlay--active')
    const opsRow = page.locator('tbody tr', { hasText: '运维工程师' })
    await opsRow.getByRole('button', { name: '编辑' }).click()
    await expect(activeDialog.getByText('编辑权限组')).toBeVisible()
    await activeDialog.getByRole('button', { name: '全部展开' }).click()
    await expect(activeDialog.getByText('查看节点', { exact: true })).toBeVisible()
    const permTreeSearch = activeDialog.getByRole('textbox', { name: '搜索权限' })
    await permTreeSearch.fill('node.view')
    await activeDialog.getByLabel('清除 搜索权限').click()
    await expect(permTreeSearch).toHaveValue('')
    const expandAllBtn = activeDialog.getByRole('button', { name: '全部展开' })
    if (await expandAllBtn.isVisible()) {
      await expandAllBtn.click()
    }
    await expect(activeDialog.getByText('查看节点', { exact: true })).toBeVisible()
    await snap(page, '15-role-editor-simple.png')

    // 3. Switch to Pro Mode inside Role Editor -> inspect Tree & Advanced Rules
    await activeDialog.getByRole('button', { name: '专业模式', exact: true }).click()
    await activeDialog.getByRole('tab', { name: '权限树' }).click()
    await expect(activeDialog.getByRole('button', { name: '全部收起' })).toBeVisible()
    await expect(activeDialog.getByText('查看节点', { exact: true })).toBeVisible()
    await snap(page, '16-role-editor-pro-tree.png')
    await activeDialog.getByRole('tab', { name: /高级节点规则/ }).click()
    await expect(activeDialog.getByText('节点组: 北京 GPU 生产集群')).toBeVisible()
    await snap(page, '17-role-editor-pro-nodes.png')
    await activeDialog.getByRole('button', { name: '取消', exact: true }).click()
    await expect(activeDialog).toHaveCount(0)

    // 4. Pro Mode Roles Table (shows Weight + human-readable parent names!)
    await expect(page.getByRole('columnheader', { name: '权重 (Weight)' })).toBeVisible()
    await snap(page, '18-roles-pro-light.png')

    // 5. Delete custom empty role without forced OTP when unbound
    const customRow = page.locator('tbody tr', { hasText: '安全审计员' })
    await customRow.getByRole('button', { name: /更多操作/ }).click()
    await page.locator('.v-overlay--active .v-list-item', { hasText: '删除' }).click()
    await expect(activeDialog.getByText('确认永久删除角色')).toBeVisible()
    await snap(page, '19-delete-role-dialog.png')
    await activeDialog.getByRole('button', { name: '删除', exact: true }).click()
    await expect(activeDialog).toHaveCount(0)
    expect(state.lastDeleteGroupPayload).toEqual({ code: '' })
    await expect(page.locator('tbody tr', { hasText: '安全审计员' })).toHaveCount(0)

    // 6. Promotion Tracks Tab (UserSelector + step highlighting + create track dialog)
    await page.getByRole('tab', { name: '晋升轨道' }).click()
    await expect(page.getByText('默认成员晋升轨道')).toBeVisible()
    await page.getByRole('combobox', { name: '选择目标用户' }).click()
    await page.locator('.v-overlay--active .v-list-item', { hasText: 'chen_ops' }).first().click()
    await expect(page.getByRole('button', { name: '晋升', exact: true })).toBeEnabled()
    await expect(page.getByRole('button', { name: '降级', exact: true })).toBeEnabled()
    await snap(page, '20-roles-tracks.png')

    // 7. Permission Inspector Tab (UserSelector + Permission Combobox searching by code + Verdict)
    await page.getByRole('tab', { name: '权限排查' }).click()
    await expect(page.getByText('权限裁决排查器')).toBeVisible()
    await page.getByRole('combobox', { name: '选择要排查的用户' }).click()
    await page.locator('.v-overlay--active .v-list-item', { hasText: 'chen_ops' }).first().click()
    const permCombobox = page.getByRole('combobox', { name: '选择或输入权限节点' })
    await permCombobox.click()
    await permCombobox.fill('node.view')
    await page.locator('.v-overlay--active .v-list-item', { hasText: 'node.view' }).first().click()
    await page.getByRole('button', { name: '排查', exact: true }).click()
    await expect(page.getByText('允许访问')).toBeVisible()
    await expect(page.getByText('最终命中规则')).toBeVisible()
    await snap(page, '21-roles-inspector.png')

    // 8. Dark Mode Roles Table
    await page.getByRole('tab', { name: /权限组管理/ }).click()
    await page.evaluate(() => window.localStorage.setItem('tenon-theme-preference', 'dark'))
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.reload()
    await expect(page.getByRole('button', { name: /详情.*运维工程师/ })).toBeVisible()
    await snap(page, '22-roles-desktop-dark.png')

    // 9. Mobile viewport check (390x844)
    await page.emulateMedia({ colorScheme: 'light' })
    await page.evaluate(() => window.localStorage.setItem('tenon-theme-preference', 'light'))
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    await expect(page.getByRole('button', { name: /详情.*运维工程师/ })).toBeVisible()
    await snap(page, '23-roles-mobile.png')

    expect(consoleErrors).toEqual([])
  })
})
