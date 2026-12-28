import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import vuetify from '@/plugins/vuetify'
import { useUserStore } from '@/store/userInfo'

const mocks = vi.hoisted(() => ({
  getUserList: vi.fn(),
  updateUserInfoApi: vi.fn(),
  resetUserTwoFactorApi: vi.fn(),
  getPasswordResetRequestsApi: vi.fn(),
  approvePasswordResetRequestApi: vi.fn(),
  rejectPasswordResetRequestApi: vi.fn(),
  listGroups: vi.fn(),
  collectOperationTwoFactorCode: vi.fn(),
  confirmDialog: vi.fn((_title: string, _text: string, cb: () => unknown) => cb()),
  showSuccess: vi.fn(),
  showError: vi.fn(),
  showInfo: vi.fn(),
  showWarning: vi.fn(),
}))

vi.mock('@/shared/api/users', () => ({
  default: {
    getUserList: (...args: unknown[]) => mocks.getUserList(...args),
  },
  updateUserInfoApi: (...args: unknown[]) => mocks.updateUserInfoApi(...args),
  resetUserTwoFactorApi: (...args: unknown[]) => mocks.resetUserTwoFactorApi(...args),
  getPasswordResetRequestsApi: (...args: unknown[]) => mocks.getPasswordResetRequestsApi(...args),
  approvePasswordResetRequestApi: (...args: unknown[]) => mocks.approvePasswordResetRequestApi(...args),
  rejectPasswordResetRequestApi: (...args: unknown[]) => mocks.rejectPasswordResetRequestApi(...args),
}))

vi.mock('@/shared/api/permission', () => ({
  default: {
    listGroups: (...args: unknown[]) => mocks.listGroups(...args),
  },
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: (...args: unknown[]) => mocks.collectOperationTwoFactorCode(...args),
}))

vi.mock('@/scripts/utils/confirmDialog', () => ({
  default: (title: string, text: string, cb: () => unknown) => mocks.confirmDialog(title, text, cb),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: (...args: unknown[]) => mocks.showSuccess(...args),
    showError: (...args: unknown[]) => mocks.showError(...args),
    showInfo: (...args: unknown[]) => mocks.showInfo(...args),
    showWarning: (...args: unknown[]) => mocks.showWarning(...args),
  },
}))

vi.mock('@/components/tables/users/userList.vue', () => ({
  default: {
    name: 'UserListStub',
    props: ['userList', 'loading', 'error', 'filtered'],
    emits: ['detail', 'edit', 'editPermissions', 'resetPassword', 'reset2FA', 'toggleStatus', 'delete', 'retry', 'resetFilters', 'addUser', 'update'],
    template: `
      <div>
        <span data-testid="user-count">{{ userList.length }}</span>
        <span v-for="u in userList" :key="u.id" class="user-name">{{ u.userName }}</span>
        <button data-testid="reset-password" @click="$emit('resetPassword', { id: 7, userName: 'operator' })">reset</button>
        <button data-testid="reset-2fa" @click="$emit('reset2FA', { id: 7, userName: 'operator', enable2FA: true })">reset2fa</button>
      </div>
    `,
  },
}))

vi.mock('@/components/dialogs/users/editUserPermission.vue', () => ({
  default: { name: 'EditUserPermissionStub', template: '<div />' },
}))

vi.mock('@/components/dialogs/users/newUser.vue', () => ({
  default: { name: 'NewUserStub', template: '<div />' },
}))

vi.mock('@/components/dialogs/users/EditUserDialog.vue', () => ({
  default: { name: 'EditUserDialogStub', template: '<div />' },
}))

vi.mock('@/components/dialogs/users/ResetPasswordDialog.vue', () => ({
  default: {
    name: 'ResetPasswordDialogStub',
    props: ['modelValue', 'user'],
    template: '<div data-testid="reset-password-dialog" :data-open="String(modelValue)" :data-uid="user?.id || \'\'" />',
  },
}))

vi.mock('@/components/dialogs/users/DisableUserDialog.vue', () => ({
  default: { name: 'DisableUserDialogStub', template: '<div />' },
}))

vi.mock('@/components/dialogs/users/DeleteUserDialog.vue', () => ({
  default: { name: 'DeleteUserDialogStub', template: '<div />' },
}))

vi.mock('@/components/users/UserDetailDrawer.vue', () => ({
  default: { name: 'UserDetailDrawerStub', template: '<div />' },
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
      te: () => false,
    }),
  }
})

import UserManagerLayout from './user_manager_layout.vue'

describe('user_manager_layout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useUserStore()
    store.id = 1
    store.isSuperuser = true
    store.permissions = ['*']

    mocks.getUserList.mockResolvedValue({
      data: {
        total: 0,
        list: [],
        maxPage: 0,
        currentPage: 1,
      },
    })
    mocks.getPasswordResetRequestsApi.mockResolvedValue({
      data: {
        total: 0,
        list: [],
        maxPage: 0,
        currentPage: 1,
      },
    })
    mocks.listGroups.mockResolvedValue({
      list: [],
      total: 0,
      maxPage: 0,
      currentPage: 1,
    })
    mocks.collectOperationTwoFactorCode.mockResolvedValue('')
  })

  function mountLayout() {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useUserStore()
    store.id = 1
    store.isSuperuser = true
    store.permissions = ['*']
    return mount(UserManagerLayout, {
      global: {
        mocks: { $t: (key: string) => key },
        plugins: [pinia, vuetify],
      },
    })
  }

  it('renders users from the unified paginated list payload', async () => {
    mocks.getUserList.mockResolvedValue({
      data: {
        total: 2,
        list: [
          { id: 1, userName: 'admin' },
          { id: 7, userName: 'operator' },
        ],
        maxPage: 1,
        currentPage: 1,
      },
    })

    const wrapper = mountLayout()
    await flushPromises()

    expect(wrapper.find('[data-testid="user-count"]').text()).toBe('2')
    expect(wrapper.text()).toContain('admin')
    expect(wrapper.text()).toContain('operator')
    wrapper.unmount()
  })

  it('opens the dedicated reset password dialog for the selected user', async () => {
    const wrapper = mountLayout()
    await flushPromises()

    await wrapper.find('[data-testid="reset-password"]').trigger('click')
    await flushPromises()

    const dialog = wrapper.find('[data-testid="reset-password-dialog"]')
    expect(dialog.attributes('data-open')).toBe('true')
    expect(dialog.attributes('data-uid')).toBe('7')
    wrapper.unmount()
  })

  it('confirms, collects 2FA step-up code, and calls reset user 2FA endpoint', async () => {
    mocks.collectOperationTwoFactorCode.mockResolvedValue('654321')
    mocks.resetUserTwoFactorApi.mockResolvedValue({ status: 1 })
    const wrapper = mountLayout()
    await flushPromises()

    await wrapper.find('[data-testid="reset-2fa"]').trigger('click')
    await flushPromises()

    expect(mocks.confirmDialog).toHaveBeenCalled()
    expect(mocks.collectOperationTwoFactorCode).toHaveBeenCalled()
    expect(mocks.resetUserTwoFactorApi).toHaveBeenCalledWith(7, '654321')
    wrapper.unmount()
  })

  it('does not let an older list response overwrite a newer request', async () => {
    const wrapper = mountLayout()
    await flushPromises()

    let resolveOlder!: (value: unknown) => void
    let resolveNewer!: (value: unknown) => void
    const older = new Promise((resolve) => { resolveOlder = resolve })
    const newer = new Promise((resolve) => { resolveNewer = resolve })
    mocks.getUserList.mockReset()
    mocks.getUserList.mockReturnValueOnce(older).mockReturnValueOnce(newer)

    const vm = wrapper.vm as unknown as { getUserList: (s: string, p: number) => void }
    vm.getUserList('old', 1)
    vm.getUserList('new', 1)

    resolveNewer({ data: { total: 1, list: [{ id: 2, userName: 'new-user' }], maxPage: 1, currentPage: 1 } })
    await flushPromises()
    resolveOlder({ data: { total: 1, list: [{ id: 1, userName: 'old-user' }], maxPage: 1, currentPage: 1 } })
    await flushPromises()

    expect(wrapper.text()).toContain('new-user')
    expect(wrapper.text()).not.toContain('old-user')
    wrapper.unmount()
  })

  it('handles Vuetify clearable null emission on search input without crashing', async () => {
    const wrapper = mountLayout()
    await flushPromises()

    const searchField = wrapper.findComponent({ name: 'VTextField' })
    searchField.vm.$emit('update:modelValue', 'alice')
    await flushPromises()
    searchField.vm.$emit('update:modelValue', null)
    await flushPromises()

    expect(searchField.props('modelValue')).toBe('')
    wrapper.unmount()
  })

  it('does not issue a duplicate list fetch when server clamps currentPage', async () => {
    const wrapper = mountLayout()
    await flushPromises()
    mocks.getUserList.mockClear()

    mocks.getUserList.mockResolvedValueOnce({
      data: {
        total: 1,
        list: [{ id: 1, userName: 'admin' }],
        maxPage: 1,
        currentPage: 1,
      },
    })

    const vm = wrapper.vm as unknown as { getUserList: (s: string, p: number) => void }
    vm.getUserList('', 2)
    await flushPromises()

    expect(mocks.getUserList).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
