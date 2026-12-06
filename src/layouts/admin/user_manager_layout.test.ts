import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import vuetify from '@/plugins/vuetify'

const mocks = vi.hoisted(() => ({
  getUserList: vi.fn(),
  updateUserInfoApi: vi.fn(),
  resetUserTwoFactorApi: vi.fn(),
  getPasswordResetRequestsApi: vi.fn(),
  approvePasswordResetRequestApi: vi.fn(),
  rejectPasswordResetRequestApi: vi.fn(),
  confirmDialog: vi.fn((title, text, cb) => cb()),
  showSuccess: vi.fn(),
  showInputDialog: vi.fn(),
  protectPassword: vi.fn(),
}))

vi.mock('@/shared/api/users', () => ({
  default: {
    getUserList: (...args: any[]) => mocks.getUserList(...args),
  },
  updateUserInfoApi: (...args: any[]) => mocks.updateUserInfoApi(...args),
  resetUserTwoFactorApi: (...args: any[]) => mocks.resetUserTwoFactorApi(...args),
  getPasswordResetRequestsApi: (...args: any[]) => mocks.getPasswordResetRequestsApi(...args),
  approvePasswordResetRequestApi: (...args: any[]) => mocks.approvePasswordResetRequestApi(...args),
  rejectPasswordResetRequestApi: (...args: any[]) => mocks.rejectPasswordResetRequestApi(...args),
}))

vi.mock('@/scripts/utils/confirmDialog', () => ({
  default: (title: string, text: string, cb: () => unknown) => mocks.confirmDialog(title, text, cb),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: (...args: any[]) => mocks.showSuccess(...args),
  },
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: {
    showInput_Dialog: (...args: any[]) => mocks.showInputDialog(...args),
  },
}))

vi.mock('@/scripts/utils/passwordTransport', () => ({
  protectPassword: (...args: any[]) => mocks.protectPassword(...args),
}))

vi.mock('@/components/tables/users/userList.vue', () => ({
  default: {
    name: 'UserListStub',
    props: ['userList'],
    emits: ['action', 'update'],
    template: '<div><span data-testid="user-count">{{ userList.length }}</span><span v-for="u in userList" :key="u.id" class="user-name">{{ u.userName }}</span><button data-testid="reset-password" @click="$emit(\'action\', 7, \'resetPassword\')">reset</button><button data-testid="reset-2fa" @click="$emit(\'action\', 7, \'reset2FA\')">reset2fa</button></div>',
  },
}))

vi.mock('@/components/dialogs/users/editUserPermission.vue', () => ({
  default: {
    name: 'EditUserPermissionStub',
    template: '<div />',
  },
}))

vi.mock('@/components/dialogs/users/newUser.vue', () => ({
  default: {
    name: 'NewUserStub',
    template: '<div />',
  },
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

import UserManagerLayout from './user_manager_layout.vue'

const stubs = {
  'v-btn': { template: '<button><slot /></button>' },
  'v-text-field': { template: '<input />' },
  'v-pagination': { template: '<nav />' },
}

describe('user_manager_layout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getUserList.mockResolvedValue({
      data: {
        list: [],
        maxPage: 0,
        currentPage: 1,
      },
    })
    mocks.showInputDialog.mockResolvedValue('closed')
    mocks.protectPassword.mockResolvedValue({ encrypted_password: 'ciphertext' })
  })

  it('renders users from the unified paginated list payload', async () => {
    mocks.getUserList.mockResolvedValue({
      data: {
        list: [
          { id: 1, userName: 'admin' },
          { id: 7, userName: 'operator' },
        ],
        maxPage: 1,
        currentPage: 1,
      },
    })

    const wrapper = mount(UserManagerLayout, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        plugins: [vuetify],
        stubs,
      },
    })

    await nextTick()
    await nextTick()

    expect(wrapper.find('[data-testid="user-count"]').text()).toBe('2')
    expect(wrapper.text()).toContain('admin')
    expect(wrapper.text()).toContain('operator')
  })

  it('submits reset password inside the input dialog so backend errors stay on the field', async () => {
    const wrapper = mount(UserManagerLayout, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        plugins: [vuetify],
        stubs,
      },
    })

    await nextTick()
    await wrapper.find('[data-testid="reset-password"]').trigger('click')

    const args = mocks.showInputDialog.mock.calls[0]
    const submit = args[8]
    expect(args.slice(0, 4)).toEqual([
      'userManagement.dialogs.resetPassword',
      'userManagement.placeholders.newPassword',
      '',
      'password',
    ])
    expect(typeof submit).toBe('function')

    mocks.updateUserInfoApi.mockResolvedValue({ status: 1 })
    await submit('NewWeakPassword')

    expect(mocks.protectPassword).toHaveBeenCalledWith('NewWeakPassword', 'password', 'encrypted_password')
    expect(mocks.updateUserInfoApi).toHaveBeenCalledWith(7, { encrypted_password: 'ciphertext' })
  })

  it('confirms and calls reset user 2FA endpoint', async () => {
    mocks.resetUserTwoFactorApi.mockResolvedValue({ status: 1 })
    const wrapper = mount(UserManagerLayout, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        plugins: [vuetify],
        stubs,
      },
    })

    await nextTick()
    await wrapper.find('[data-testid="reset-2fa"]').trigger('click')
    await nextTick()

    expect(mocks.confirmDialog).toHaveBeenCalled()
    expect(mocks.resetUserTwoFactorApi).toHaveBeenCalledWith(7)
  })

  it('does not let an older list response overwrite a newer request', async () => {
    const wrapper = mount(UserManagerLayout, {
      global: {
        mocks: { $t: (key: string) => key },
        plugins: [vuetify],
        stubs,
      },
    })
    await flushPromises()

    let resolveOlder!: (value: unknown) => void
    let resolveNewer!: (value: unknown) => void
    const older = new Promise((resolve) => { resolveOlder = resolve })
    const newer = new Promise((resolve) => { resolveNewer = resolve })
    mocks.getUserList.mockReset()
    mocks.getUserList.mockReturnValueOnce(older).mockReturnValueOnce(newer)

    const vm = wrapper.vm as any
    vm.getUserList('old', 1)
    vm.getUserList('new', 1)

    resolveNewer({ data: { list: [{ id: 2, userName: 'new-user' }], maxPage: 1, currentPage: 1 } })
    await flushPromises()
    resolveOlder({ data: { list: [{ id: 1, userName: 'old-user' }], maxPage: 1, currentPage: 1 } })
    await flushPromises()

    expect(wrapper.text()).toContain('new-user')
    expect(wrapper.text()).not.toContain('old-user')
  })
})
