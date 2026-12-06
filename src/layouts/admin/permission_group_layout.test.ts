import { describe, expect, it } from 'vitest'
import {
  evaluatePermissionSnapshot,
  hasPermission,
  matchNodeSpecificity,
} from '@/shared/auth/permission'
import { usePermissionEditorMode } from '@/composables/usePermissionEditorMode'
import type { UserPermissionSnapshot } from '@/types/permission'

describe('Frontend LP permission evaluator', () => {
  it('computes wildcard specificity hierarchy accurately', () => {
    expect(matchNodeSpecificity('node.file.read', 'node.file.read')).toBe(1000)
    expect(matchNodeSpecificity('node.*.read', 'node.file.read')).toBe(520)
    expect(matchNodeSpecificity('node.file.*', 'node.file.read')).toBe(120)
    expect(matchNodeSpecificity('node.*', 'node.file.read')).toBe(110)
    expect(matchNodeSpecificity('*', 'node.file.read')).toBe(1)
    expect(matchNodeSpecificity('node.file.*', 'node.files.read')).toBeNull()
  })

  it('evaluates weight, negation, context, and expiry consistently with backend', () => {
    const snapshot: UserPermissionSnapshot = {
      user_id: 2,
      is_superuser: false,
      max_weight: 500,
      memberships: [],
      earliest_expiry_ts: null,
      rules: [
        {
          node: 'node.*',
          value: true,
          source_type: 'group',
          source_group_id: 2,
          source_group_key: 'admin',
          source_group_name: 'Admin',
          weight: 500,
          depth: 0,
          inheritance_chain: ['admin'],
          contexts: {},
          expires_at_ts: null,
        },
        {
          node: 'node.terminal.pivot',
          value: false,
          source_type: 'group',
          source_group_id: 2,
          source_group_key: 'admin',
          source_group_name: 'Admin',
          weight: 500,
          depth: 0,
          inheritance_chain: ['admin'],
          contexts: {},
          expires_at_ts: null,
        },
        {
          node: 'node.power.reboot',
          value: true,
          source_type: 'user',
          source_group_id: null,
          source_group_key: '',
          source_group_name: '',
          weight: 0,
          depth: 0,
          inheritance_chain: [],
          contexts: { node_group: '5' },
          expires_at_ts: null,
        },
      ],
    }

    expect(evaluatePermissionSnapshot(snapshot, 'node.file.write')).toBe(true)
    expect(evaluatePermissionSnapshot(snapshot, 'node.terminal.pivot')).toBe(false)
    expect(hasPermission({ mode: 'all', codes: ['node.power.reboot'] }, [], false, snapshot, { node_group: '5' })).toBe(true)
  })

  it('orders ties by context specificity, then deny priority, then inheritance depth', () => {
    const base = {
      source_type: 'group' as const,
      source_group_id: 2,
      source_group_key: 'ops',
      source_group_name: 'Ops',
      expires_at_ts: null,
      inheritance_chain: ['ops'],
    }
    const snapshot: UserPermissionSnapshot = {
      user_id: 2,
      is_superuser: false,
      max_weight: 300,
      memberships: [],
      earliest_expiry_ts: null,
      rules: [
        { ...base, node: 'node.*', value: true, weight: 300, depth: 0, contexts: {} },
        { ...base, node: 'node.file.*', value: true, weight: 300, depth: 0, contexts: { node_group: '5' } },
        { ...base, node: 'node.file.read', value: false, weight: 300, depth: 1, contexts: {} },
      ],
    }

    // 同权重同时命中时，带上下文的具体规则优先于全局通配。
    expect(evaluatePermissionSnapshot(snapshot, 'node.file.read', { node_group: '5' })).toBe(true)
    // 不带上下文查询时只剩精确拒绝与全局通配，精确拒绝取胜。
    expect(evaluatePermissionSnapshot(snapshot, 'node.file.read', {})).toBe(false)
    // 全局通配仍覆盖其它节点权限；命名空间外的码默认拒绝。
    expect(evaluatePermissionSnapshot(snapshot, 'node.file.write', {})).toBe(true)
    expect(evaluatePermissionSnapshot(snapshot, 'agent.use', {})).toBe(false)
  })

  it('lets user-level rules outrank group rules regardless of weight', () => {
    const snapshot: UserPermissionSnapshot = {
      user_id: 2,
      is_superuser: false,
      max_weight: 900,
      memberships: [],
      earliest_expiry_ts: null,
      rules: [
        {
          node: 'node.file.*',
          value: true,
          source_type: 'group',
          source_group_id: 3,
          source_group_key: 'admin',
          source_group_name: 'Admin',
          weight: 900,
          depth: 0,
          inheritance_chain: ['admin'],
          contexts: {},
          expires_at_ts: null,
        },
        {
          node: 'node.file.read',
          value: false,
          source_type: 'user',
          source_group_id: null,
          source_group_key: '',
          source_group_name: '',
          weight: 0,
          depth: 0,
          inheritance_chain: [],
          contexts: {},
          expires_at_ts: null,
        },
      ],
    }

    expect(evaluatePermissionSnapshot(snapshot, 'node.file.read')).toBe(false)
    expect(evaluatePermissionSnapshot(snapshot, 'node.file.write')).toBe(true)
  })

  it('ignores rules that expired at the reference instant', () => {
    const snapshot: UserPermissionSnapshot = {
      user_id: 2,
      is_superuser: false,
      max_weight: 300,
      memberships: [],
      earliest_expiry_ts: 1000,
      rules: [
        {
          node: 'node.file.read',
          value: true,
          source_type: 'group',
          source_group_id: 2,
          source_group_key: 'ops',
          source_group_name: 'Ops',
          weight: 300,
          depth: 0,
          inheritance_chain: ['ops'],
          contexts: {},
          expires_at_ts: 1000,
        },
      ],
    }

    expect(evaluatePermissionSnapshot(snapshot, 'node.file.read', {}, 999)).toBe(true)
    expect(evaluatePermissionSnapshot(snapshot, 'node.file.read', {}, 1000)).toBe(false)
  })

  it('defaults permission editor mode to simple and persists simple/pro toggles', () => {
    window.localStorage.removeItem('sm_permission_editor_mode')
    const { mode, setMode } = usePermissionEditorMode()
    expect(mode.value).toBe('simple')

    setMode('pro')
    expect(mode.value).toBe('pro')
    expect(window.localStorage.getItem('sm_permission_editor_mode')).toBe('pro')

    setMode('simple')
    expect(mode.value).toBe('simple')
    expect(window.localStorage.getItem('sm_permission_editor_mode')).toBe('simple')
  })
})
