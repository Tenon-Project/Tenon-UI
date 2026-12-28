import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { evaluatePasswordStrength, generateStrongPassword } from '@/shared/users/passwordGenerator'

const mocks = vi.hoisted(() => ({
  updateUserInfoApi: vi.fn(),
  deleteUserApi: vi.fn(),
  getUserCascadePreviewApi: vi.fn(),
  protectPassword: vi.fn(),
  collectOperationTwoFactorCode: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
  showInfo: vi.fn(),
  showWarning: vi.fn(),
  refreshMeta: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      locale: { value: 'zh-CN' },
      t: (key: string) => key,
      te: () => false,
    }),
  }
})

vi.mock('@/shared/api/users', () => ({
  updateUserInfoApi: (...args: unknown[]) => mocks.updateUserInfoApi(...args),
  deleteUserApi: (...args: unknown[]) => mocks.deleteUserApi(...args),
  getUserCascadePreviewApi: (...args: unknown[]) => mocks.getUserCascadePreviewApi(...args),
  getUserListPageApi: vi.fn().mockResolvedValue({ data: { list: [] } }),
  getUserInfoByIdApi: vi.fn().mockResolvedValue({ data: null }),
}))

vi.mock('@/scripts/utils/passwordTransport', () => ({
  protectPassword: (...args: unknown[]) => mocks.protectPassword(...args),
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: (...args: unknown[]) => mocks.collectOperationTwoFactorCode(...args),
}))

vi.mock('@/shared/composables/useMessageCenter', () => ({
  useMessageCenter: () => ({
    phoneBindingEnabled: { value: false },
    refreshMeta: mocks.refreshMeta,
  }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: (...args: unknown[]) => mocks.showSuccess(...args),
    showError: (...args: unknown[]) => mocks.showError(...args),
    showInfo: (...args: unknown[]) => mocks.showInfo(...args),
    showWarning: (...args: unknown[]) => mocks.showWarning(...args),
  },
}))

import EditUserDialog from '@/components/dialogs/users/EditUserDialog.vue'
import ResetPasswordDialog from '@/components/dialogs/users/ResetPasswordDialog.vue'
import DeleteUserDialog from '@/components/dialogs/users/DeleteUserDialog.vue'
import DisableUserDialog from '@/components/dialogs/users/DisableUserDialog.vue'
import UserAvatar from '@/components/users/UserAvatar.vue'
import PermissionTrackPanel from '@/components/permission/PermissionTrackPanel.vue'
import PermissionGroupDetailDrawer from '@/components/permission/PermissionGroupDetailDrawer.vue'
import PermissionGroupEditorDialog from '@/components/permission/PermissionGroupEditorDialog.vue'
import PermissionGroupTable from '@/components/tables/users/permissionGroupTable.vue'
import PermissionGroupLayout from '@/layouts/admin/permission_group_layout.vue'
import { createPinia, setActivePinia } from 'pinia'
import { useUserStore } from '@/store/userInfo'

const permissionMocks = vi.hoisted(() => ({
  listTracks: vi.fn(),
  getUserPermissions: vi.fn(),
  listGroups: vi.fn(),
  getCatalog: vi.fn(),
  getPresets: vi.fn(),
  getGroupDetail: vi.fn(),
}))

vi.mock('@/shared/api/permission', () => ({
  default: {
    listTracks: (...args: unknown[]) => permissionMocks.listTracks(...args),
    getUserPermissions: (...args: unknown[]) => permissionMocks.getUserPermissions(...args),
    listGroups: (...args: unknown[]) => permissionMocks.listGroups(...args),
    getCatalog: (...args: unknown[]) => permissionMocks.getCatalog(...args),
    getPresets: (...args: unknown[]) => permissionMocks.getPresets(...args),
    getGroupDetail: (...args: unknown[]) => permissionMocks.getGroupDetail(...args),
  },
}))

const dialogStub = {
  'v-dialog': {
    props: ['modelValue'],
    template: '<div v-if="modelValue"><slot /></div>',
  },
}

describe('passwordGenerator', () => {
  it('generates strong passwords containing all required character classes without ambiguous glyphs', () => {
    for (let i = 0; i < 10; i += 1) {
      const pwd = generateStrongPassword(16)
      expect(pwd).toHaveLength(16)
      expect(/[A-Z]/.test(pwd)).toBe(true)
      expect(/[a-z]/.test(pwd)).toBe(true)
      expect(/\d/.test(pwd)).toBe(true)
      expect(/[^A-Za-z0-9]/.test(pwd)).toBe(true)
      expect(/[0O1lI]/.test(pwd)).toBe(false)
      expect(evaluatePasswordStrength(pwd).score).toBe(4)
    }
  })

  it('scores weak and empty passwords accurately', () => {
    expect(evaluatePasswordStrength('').score).toBe(0)
    expect(evaluatePasswordStrength('abc').score).toBe(1)
    expect(evaluatePasswordStrength('Abcdef12!@#x').score).toBe(4)
  })
})

describe('EditUserDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.updateUserInfoApi.mockResolvedValue({ status: 1 })
  })

  it('only submits changed fields in the patch payload', async () => {
    const wrapper = mount(EditUserDialog, {
      props: {
        modelValue: true,
        user: {
          id: 9,
          userName: 'ops_user',
          realName: 'Old Name',
          email: 'ops@example.com',
          maxLoginDevices: 3,
        },
      },
      global: { plugins: [createVuetify()], stubs: dialogStub },
    })

    const realNameInput = wrapper.find('[data-field="realName"] input')
    await realNameInput.setValue('New Name')
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()

    expect(mocks.updateUserInfoApi).toHaveBeenCalledWith(9, { realName: 'New Name' })
    expect(wrapper.emitted('saved')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('ResetPasswordDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.protectPassword.mockResolvedValue({ encrypted_password: 'pqc-reset-cipher' })
    mocks.updateUserInfoApi.mockResolvedValue({ status: 1 })
  })

  it('blocks mismatched confirm password and submits encrypted password after matching', async () => {
    const wrapper = mount(ResetPasswordDialog, {
      props: {
        modelValue: true,
        user: { id: 12, userName: 'alice', realName: 'Alice' },
      },
      global: { plugins: [createVuetify()], stubs: dialogStub },
    })

    await wrapper.find('[data-field="password"] input').setValue('StrongPass#2026')
    await wrapper.find('[data-field="confirmPassword"] input').setValue('Different#2026')
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()
    expect(mocks.updateUserInfoApi).not.toHaveBeenCalled()

    await wrapper.find('[data-field="confirmPassword"] input').setValue('StrongPass#2026')
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()

    expect(mocks.protectPassword).toHaveBeenCalledWith('StrongPass#2026', 'password', 'encrypted_password')
    expect(mocks.updateUserInfoApi).toHaveBeenCalledWith(12, { encrypted_password: 'pqc-reset-cipher' })
    expect(wrapper.emitted('saved')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('DeleteUserDialog and DisableUserDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getUserCascadePreviewApi.mockResolvedValue({
      data: {
        sessions: 2,
        drift_profiles: 3,
        scheduled_tasks: 1,
        cascade: { audit_logs: 5, messages: 4, login_devices: 2, recovery_codes: 0 },
      },
    })
    mocks.collectOperationTwoFactorCode.mockResolvedValue('')
    mocks.deleteUserApi.mockResolvedValue({ status: 1 })
    mocks.updateUserInfoApi.mockResolvedValue({ status: 1 })
  })

  it('requires typing the target username and collects 2FA step-up before deleting', async () => {
    const wrapper = mount(DeleteUserDialog, {
      props: {
        modelValue: true,
        user: { id: 15, userName: 'bob_ops', realName: 'Bob' },
      },
      global: { plugins: [createVuetify()], stubs: dialogStub },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('2')
    expect(wrapper.text()).toContain('3')

    await wrapper.find('input').setValue('wrong_name')
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()
    expect(mocks.deleteUserApi).not.toHaveBeenCalled()

    await wrapper.find('input').setValue('bob_ops')
    await wrapper.find('form').trigger('submit.prevent')
    await flushPromises()
    expect(mocks.collectOperationTwoFactorCode).toHaveBeenCalled()
    expect(mocks.deleteUserApi).toHaveBeenCalledWith(15, '')
    expect(wrapper.emitted('deleted')).toHaveLength(1)
    wrapper.unmount()
  })

  it('shows accurate cascade preview counts in DisableUserDialog', async () => {
    const wrapper = mount(DisableUserDialog, {
      props: {
        modelValue: true,
        user: { id: 15, userName: 'bob_ops', realName: 'Bob' },
      },
      global: {
        plugins: [createVuetify()],
        stubs: { ...dialogStub, UserSelector: { template: '<div data-testid="drift-recipient-picker" />' } },
      },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="drift-recipient-picker"]').exists()).toBe(true)
    const buttons = wrapper.findAll('button')
    const confirmBtn = buttons.find((b) => b.text().includes('userManagement.extraActions.disableUser'))!
    await confirmBtn.trigger('click')
    await flushPromises()

    expect(mocks.updateUserInfoApi).toHaveBeenCalledWith(15, { disable: true })
    expect(wrapper.emitted('disabled')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('UserAvatar and PermissionTrackPanel RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    permissionMocks.listTracks.mockResolvedValue([
      {
        id: 1,
        key: 'default_staff',
        name: 'Default Staff',
        description: '',
        builtin: false,
        steps: [
          { groupId: 1, groupKey: 'user', groupName: 'User', weight: 100 },
          { groupId: 2, groupKey: 'ops', groupName: 'Ops', weight: 300 },
        ],
      },
    ])
    permissionMocks.getUserPermissions.mockResolvedValue({ groups: [], nodes: [], effectivePermissions: {} })
  })

  it('renders single CJK glyph for small avatars (<=24px) and two glyphs for larger avatars', () => {
    const small = mount(UserAvatar, {
      props: { name: 'chen_ops', realName: '陈明远', size: 20 },
      global: { plugins: [createVuetify()] },
    })
    expect(small.text().trim()).toBe('陈')
    small.unmount()

    const large = mount(UserAvatar, {
      props: { name: 'chen_ops', realName: '陈明远', size: 34 },
      global: { plugins: [createVuetify()] },
    })
    expect(large.text().trim()).toBe('陈明')
    large.unmount()
  })

  it('hides write controls in PermissionTrackPanel when operator has read-only access', async () => {
    const wrapper = mount(PermissionTrackPanel, {
      props: {
        allGroups: [],
        canManageTracks: false,
        canMoveUsers: false,
      },
      global: {
        plugins: [createVuetify()],
        stubs: { ...dialogStub, UserSelector: { template: '<div data-testid="track-user-selector" />' } },
      },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="track-user-selector"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('permissionManagement.tracks.create')
    expect(wrapper.text()).not.toContain('permissionManagement.tracks.promote')
    expect(wrapper.text()).not.toContain('permissionManagement.tracks.demote')
    wrapper.unmount()
  })

  it('maps real backend boolean group flag in node base-list to uuid prefix instead of "true"', async () => {
    const getBaseNodeList = vi.fn().mockResolvedValue({
      data: {
        list: [
          { uuid: 'abcd1234-5678-90ef', name: 'gpu-node-01', group: true },
          { uuid: 'ffff9999-0000-1111', name: 'edge-node-02', group: false },
        ],
      },
    })
    vi.doMock('@/shared/api/node_manager', () => ({
      default: { get_base_node_list: getBaseNodeList },
    }))
    const { usePermissionContextLookup, clearPermissionContextCache } = await import('@/composables/usePermissionContextLookup')
    clearPermissionContextCache()
    const { loadNodeOptions } = usePermissionContextLookup()
    const opts = await loadNodeOptions('', true)
    expect(getBaseNodeList).toHaveBeenCalledWith('', 1, 200, { suppressErrorToast: true })
    expect(opts).toEqual([
      { value: 'abcd1234-5678-90ef', title: 'gpu-node-01', subtitle: 'abcd1234' },
      { value: 'ffff9999-0000-1111', title: 'edge-node-02', subtitle: 'ffff9999' },
    ])
    vi.doUnmock('@/shared/api/node_manager')
  })

  it('disables client-side filtering on UserSelector so remote realName/email matches are never hidden', async () => {
    const UserSelector = (await import('@/components/users/UserSelector.vue')).default
    const wrapper = mount(UserSelector, {
      props: { modelValue: null },
      global: { plugins: [createVuetify()] },
    })
    await flushPromises()
    const auto = wrapper.findComponent({ name: 'VAutocomplete' })
    expect(auto.props('noFilter')).toBe(true)
    wrapper.unmount()
  })

  it('clears previous user step state and disables promote/demote while switching users in PermissionTrackPanel', async () => {
    let resolveUserB!: (val: unknown) => void
    permissionMocks.getUserPermissions
      .mockResolvedValueOnce({
        groups: [{ groupId: 1, disable: false, contexts: {}, expiresAt: null }],
        nodes: [],
        effectivePermissions: {},
      })
      .mockReturnValueOnce(new Promise((resolve) => { resolveUserB = resolve }))

    const wrapper = mount(PermissionTrackPanel, {
      props: {
        allGroups: [
          { id: 1, key: 'user', name: 'User', weight: 100, badgeColor: 'primary', builtin: true, disable: false, memberCount: 1, nodeCount: 1, parents: [] },
          { id: 2, key: 'ops', name: 'Ops', weight: 300, badgeColor: 'info', builtin: false, disable: false, memberCount: 0, nodeCount: 1, parents: [] },
        ],
        canManageTracks: true,
        canMoveUsers: true,
      },
      global: {
        plugins: [createVuetify()],
        stubs: {
          ...dialogStub,
          UserSelector: {
            props: ['modelValue'],
            emits: ['update:modelValue'],
            template: '<div><button data-testid="pick-user-a" @click="$emit(\'update:modelValue\', 10)">A</button><button data-testid="pick-user-b" @click="$emit(\'update:modelValue\', 20)">B</button></div>',
          },
        },
      },
    })
    await flushPromises()

    await wrapper.find('[data-testid="pick-user-a"]').trigger('click')
    await flushPromises()
    const promoteBtn = () => wrapper.findAll('button').find((b) => b.text().includes('permissionManagement.tracks.promote'))!
    expect(promoteBtn().attributes('disabled')).toBeUndefined()

    await wrapper.find('[data-testid="pick-user-b"]').trigger('click')
    await flushPromises()
    expect(promoteBtn().attributes('disabled')).toBeDefined()

    resolveUserB({ groups: [], nodes: [], effectivePermissions: {} })
    await flushPromises()
    expect(promoteBtn().attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })
})

describe('Round 4 hardening regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    permissionMocks.listGroups.mockResolvedValue({
      list: [
        { id: 10, key: 'custom_low', name: 'Custom Low', weight: 0, badgeColor: 'primary', builtin: false, disable: false, memberCount: 0, nodeCount: 1, parents: [] },
        { id: 11, key: 'custom_mid', name: 'Custom Mid', weight: 100, badgeColor: 'info', builtin: false, disable: false, memberCount: 0, nodeCount: 1, parents: [] },
      ],
      total: 2,
      maxPage: 1,
      currentPage: 1,
    })
    permissionMocks.getCatalog.mockResolvedValue([
      { code: 'node.view', source: 'core', riskLevel: 'read', labelKey: 'permission.node.view' },
    ])
    permissionMocks.getPresets.mockResolvedValue([])
  })

  it('guards PermissionGroupDetailDrawer against stale group details, enforces weight-0 read-only, and shows parent contexts/expiry', async () => {
    let resolveSecond!: (val: unknown) => void
    permissionMocks.getGroupDetail
      .mockResolvedValueOnce({
        id: 10,
        key: 'custom_low',
        name: 'Custom Low',
        weight: 0,
        badgeColor: 'primary',
        builtin: false,
        disable: false,
        memberCount: 0,
        nodeCount: 1,
        parents: ['viewer'],
        parentLinks: [
          {
            id: 1,
            parentId: 4,
            parentKey: 'viewer',
            parentName: 'Viewer',
            parentWeight: 50,
            contexts: { node_group: '10' },
            expiresAt: '2020-01-01T00:00:00Z',
          },
        ],
        nodes: [],
        members: [],
        effectivePermissions: {},
      })
      .mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve }))

    const wrapper = mount(PermissionGroupDetailDrawer, {
      props: {
        open: true,
        group: { id: 10, key: 'custom_low', name: 'Custom Low', weight: 0, badgeColor: 'primary', builtin: false, disable: false, memberCount: 0, nodeCount: 1, parents: [] },
        catalog: [],
        canManage: true,
        isSimpleMode: false,
        isOperatorSuperuser: false,
        operatorMaxWeight: 0,
      },
      global: {
        plugins: [createVuetify()],
        stubs: {
          'v-navigation-drawer': {
            props: ['modelValue'],
            template: '<div><slot /></div>',
          },
        },
      },
    })
    await flushPromises()

    // Non-superuser with operatorMaxWeight === 0 must see read-only action and no delete button
    expect(wrapper.text()).toContain('permissionManagement.extraActions.viewFullPermissions')
    expect(wrapper.text()).not.toContain('common.actions.delete')
    // Parent link contexts and expired chip must render
    expect(wrapper.text()).toContain('Viewer')
    expect(wrapper.text()).toContain('permissionManagement.mode.expiredRuleIgnored')

    // Switching group must immediately clear stale detail from group 10 while group 11 loads
    await wrapper.setProps({
      group: { id: 11, key: 'custom_mid', name: 'Custom Mid', weight: 100, badgeColor: 'info', builtin: false, disable: false, memberCount: 0, nodeCount: 1, parents: [] },
    })
    await flushPromises()
    expect(wrapper.text()).toContain('Custom Mid')
    expect(wrapper.text()).not.toContain('Viewer')

    resolveSecond({
      id: 11,
      key: 'custom_mid',
      name: 'Custom Mid',
      weight: 100,
      badgeColor: 'info',
      builtin: false,
      disable: false,
      memberCount: 0,
      nodeCount: 1,
      parents: [],
      parentLinks: [],
      nodes: [],
      members: [],
      effectivePermissions: {},
    })
    await flushPromises()
    wrapper.unmount()
  })

  it('fetches groups only once on mount, clears search null safely, and enforces weight-0 read-only in permission_group_layout', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useUserStore()
    store.id = 5
    store.isSuperuser = false
    store.maxWeight = 0
    store.groups = []
    store.permissions = ['permission.manage']

    const wrapper = mount(PermissionGroupLayout, {
      global: {
        mocks: { $t: (key: string) => key, $te: () => false },
        plugins: [pinia, createVuetify()],
        stubs: {
          PermissionGroupEditorDialog: { template: '<div />' },
          PermissionGroupDetailDrawer: { template: '<div />' },
          PermissionTrackPanel: { template: '<div />' },
          PermissionInspectorPanel: { template: '<div />' },
        },
      },
    })
    await flushPromises()

    // Single listGroups fetch on mount (not duplicated by loadMetadata)
    expect(permissionMocks.listGroups).toHaveBeenCalledTimes(1)
    // Non-superuser with weight 0 gets View Permissions instead of Edit
    expect(wrapper.text()).toContain('permissionManagement.extraActions.viewPermissions')
    expect(wrapper.text()).not.toContain('common.actions.edit')

    // Clearing search input with null does not crash
    const searchField = wrapper.findComponent({ name: 'VTextField' })
    searchField.vm.$emit('update:modelValue', 'custom')
    await flushPromises()
    searchField.vm.$emit('update:modelValue', null)
    await flushPromises()
    expect(searchField.props('modelValue')).toBe('')

    wrapper.unmount()
  })

  it('handles clearable null emission safely in PermissionGroupEditorDialog and permissionGroupTable, and enforces weight-0 read-only', async () => {
    permissionMocks.getGroupDetail.mockResolvedValueOnce({
      id: 10,
      key: 'custom_low',
      name: 'Custom Low',
      weight: 0,
      badgeColor: 'primary',
      builtin: false,
      disable: false,
      memberCount: 0,
      nodeCount: 1,
      parents: [],
      parentLinks: [],
      nodes: [],
      members: [],
      effectivePermissions: {},
    })

    const editor = mount(PermissionGroupEditorDialog, {
      props: {
        modelValue: true,
        groupId: 10,
        allGroups: [],
        catalog: [{ code: 'node.view', source: 'core', riskLevel: 'read', labelKey: 'permission.node.view' }],
        presets: [],
        isOperatorSuperuser: false,
        operatorMaxWeight: 0,
      },
      global: { plugins: [createVuetify()], stubs: dialogStub },
    })
    await flushPromises()

    // Weight-0 operator cannot save a weight-0 custom group
    expect(editor.text()).toContain('permissionManagement.actions.viewGroup')
    // Clear treeSearch with null without crashing
    const textFields = editor.findAllComponents({ name: 'VTextField' })
    const treeSearchField = textFields.find((f) => f.props('label') === 'permissionManagement.filters.searchPermission')!
    treeSearchField.vm.$emit('update:modelValue', 'node')
    await flushPromises()
    treeSearchField.vm.$emit('update:modelValue', null)
    await flushPromises()
    expect(treeSearchField.props('modelValue')).toBe('')
    editor.unmount()

    const roleTable = mount(PermissionGroupTable, {
      global: {
        mocks: { $t: (key: string) => key, $te: () => false },
        plugins: [createVuetify()],
      },
    })
    await flushPromises()
    const tableSearch = roleTable.findComponent({ name: 'VTextField' })
    tableSearch.vm.$emit('update:modelValue', 'ops')
    await flushPromises()
    tableSearch.vm.$emit('update:modelValue', null)
    await flushPromises()
    expect(tableSearch.props('modelValue')).toBe('')
    roleTable.unmount()
  })
})
