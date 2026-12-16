import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  addUserApi: vi.fn(),
}))

vi.mock('@/shared/api/users', () => ({
  addUserApi: mocks.addUserApi,
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiErrorMsg: vi.fn(),
    showApiSuccess: vi.fn(),
  },
}))

import NewUser from './newUser.vue'

const stubs = {
  // v-dialog stub 需反映关闭态渲染契约（关闭后内容不挂载）：
  // 与 PermissionApproveDialog.test.ts 的 VDialogStub 先例一致。
  'v-dialog': {
    props: ['modelValue'],
    template: '<div v-if="modelValue"><slot /></div>',
  },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-title': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-text-field': { template: '<input />' },
  'v-switch': { template: '<input type="checkbox" />' },
  'v-btn': { template: '<button><slot /></button>' },
  'v-spacer': { template: '<span />' },
  'permission-group-table': { template: '<div data-testid="permission-group-table" />' },
}

describe('newUser dialog validation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('unmounts the dialog when the parent closes it', async () => {
    const wrapper = mount(NewUser, {
      props: { flag: true },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    expect(wrapper.find('.new-user-dialog').exists()).toBe(true)
    await wrapper.setProps({ flag: false })
    expect(wrapper.find('.new-user-dialog').exists()).toBe(false)
    wrapper.unmount()
  })

  it('does not submit and marks fields when required input is missing', () => {
    const wrapper = mount(NewUser, {
      props: {
        flag: true,
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    wrapper.vm.submit()

    expect(mocks.addUserApi).not.toHaveBeenCalled()
    expect(wrapper.vm.errors.userName).toEqual(['common.validation.required'])
    expect(wrapper.vm.errors.password).toEqual(['common.validation.required'])
    expect(wrapper.vm.errors.roleId).toEqual(['permissionManagement.validation.permissionRequired'])
  })

  it('does not submit and marks email when email format is invalid', () => {
    const wrapper = mount(NewUser, {
      props: {
        flag: true,
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    const vm = wrapper.vm as any
    vm.userName = 'valid_user'
    vm.password = 'ValidPass1'
    vm.roleId = 2
    vm.email = 'invalid-email'
    vm.submit()

    expect(mocks.addUserApi).not.toHaveBeenCalled()
    expect(vm.errors.email).toEqual(['common.validation.email'])
  })
})
