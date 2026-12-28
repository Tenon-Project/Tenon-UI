import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const mocks = vi.hoisted(() => ({
  addUserApi: vi.fn(),
  listGroups: vi.fn(),
  protectPassword: vi.fn(),
  showApiErrorMsg: vi.fn(),
  showApiSuccess: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  showWarning: vi.fn(),
  refreshMeta: vi.fn(),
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

vi.mock('@/shared/api/users', () => ({
  addUserApi: (...args: unknown[]) => mocks.addUserApi(...args),
}))

vi.mock('@/shared/api/permission', () => ({
  default: {
    listGroups: (...args: unknown[]) => mocks.listGroups(...args),
  },
}))

vi.mock('@/scripts/utils/passwordTransport', () => ({
  protectPassword: (...args: unknown[]) => mocks.protectPassword(...args),
}))

vi.mock('@/shared/composables/useMessageCenter', () => ({
  useMessageCenter: () => ({
    phoneBindingEnabled: { value: false },
    refreshMeta: mocks.refreshMeta,
  }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiErrorMsg: (...args: unknown[]) => mocks.showApiErrorMsg(...args),
    showApiSuccess: (...args: unknown[]) => mocks.showApiSuccess(...args),
    showError: (...args: unknown[]) => mocks.showError(...args),
    showSuccess: (...args: unknown[]) => mocks.showSuccess(...args),
    showWarning: (...args: unknown[]) => mocks.showWarning(...args),
  },
}))

import NewUser from './newUser.vue'

const stubs = {
  'v-dialog': {
    props: ['modelValue'],
    template: '<div v-if="modelValue"><slot /></div>',
  },
}

describe('newUser dialog validation and submission', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listGroups.mockResolvedValue({
      maxPage: 1,
      currentPage: 1,
      total: 2,
      list: [
        { id: 1, key: 'user', name: '普通用户', weight: 100, builtin: true, disable: false, memberCount: 3, nodeCount: 2, parents: [] },
        { id: 2, key: 'operator', name: '运维人员', weight: 300, builtin: true, disable: false, memberCount: 1, nodeCount: 5, parents: [] },
      ],
    })
    mocks.protectPassword.mockResolvedValue({ encrypted_password: 'pqc-cipher' })
    mocks.addUserApi.mockResolvedValue({ status: 1 })
  })

  function mountDialog(flag = true) {
    return mount(NewUser, {
      props: { flag },
      global: {
        plugins: [createVuetify()],
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })
  }

  it('unmounts the dialog when the parent closes it', async () => {
    const wrapper = mountDialog(true)
    await flushPromises()
    expect(wrapper.find('.new-user-dialog').exists()).toBe(true)
    await wrapper.setProps({ flag: false })
    expect(wrapper.find('.new-user-dialog').exists()).toBe(false)
    wrapper.unmount()
  })

  it('does not submit and marks fields when required input is missing', async () => {
    const wrapper = mountDialog(true)
    await flushPromises()

    const vm = wrapper.vm as unknown as {
      submit: () => Promise<void>
      errors: { userName: string[]; password: string[] }
    }
    await vm.submit()

    expect(mocks.addUserApi).not.toHaveBeenCalled()
    expect(vm.errors.userName).toEqual(['common.validation.required'])
    expect(vm.errors.password).toEqual(['common.validation.required'])
    wrapper.unmount()
  })

  it('does not submit and marks email when email format is invalid', async () => {
    const wrapper = mountDialog(true)
    await flushPromises()

    const vm = wrapper.vm as unknown as {
      userName: string
      password: string
      email: string
      submit: () => Promise<void>
      errors: { email: string[] }
    }
    vm.userName = 'valid_user'
    vm.password = 'ValidPass1!'
    vm.email = 'invalid-email'
    await vm.submit()

    expect(mocks.addUserApi).not.toHaveBeenCalled()
    expect(vm.errors.email).toEqual(['common.validation.email'])
    wrapper.unmount()
  })

  it('submits groupIds matching backend UserCreateSerializer instead of legacy roleId', async () => {
    const wrapper = mountDialog(true)
    await flushPromises()

    const vm = wrapper.vm as unknown as {
      userName: string
      realName: string
      email: string
      password: string
      groupIds: number[]
      submit: () => Promise<void>
    }
    vm.userName = 'ops_alice'
    vm.realName = 'Alice'
    vm.email = 'alice@example.com'
    vm.password = 'StrongPass#2026'
    vm.groupIds = [2]
    await vm.submit()
    await flushPromises()

    expect(mocks.protectPassword).toHaveBeenCalledWith('StrongPass#2026', 'password', 'encrypted_password')
    expect(mocks.addUserApi).toHaveBeenCalledWith({
      userName: 'ops_alice',
      realName: 'Alice',
      email: 'alice@example.com',
      encrypted_password: 'pqc-cipher',
      disable: false,
      maxLoginDevices: 3,
      groupIds: [2],
    })
    expect(wrapper.emitted('created')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})
