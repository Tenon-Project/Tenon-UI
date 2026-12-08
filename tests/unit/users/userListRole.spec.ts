import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

import UserList from '@/components/tables/users/userList.vue'

const baseUser = {
  id: 3,
  userName: 'trainee_e2e',
  realName: 'Trainee E2E',
  email: 'trainee@example.com',
  disable: false,
  maxLoginDevices: 3,
  enable2FA: false,
  createdAt: '2026-12-08T08:54:03Z',
  lastLoginTime: '2026-12-08T08:54:03Z',
  lastLoginIP: null,
  groupIds: [1],
  primaryGroupName: '普通用户(user)',
  groups: [{ id: 1, key: 'user', name: '普通用户(user)', weight: 100 }],
}

function mountList(users: Array<Record<string, unknown>>) {
  return mount(UserList, {
    props: { userList: users },
    global: {
      plugins: [createVuetify()],
      mocks: { $t: (key: string) => key },
      stubs: { NotData: true },
    },
  })
}

describe('用户列表角色列', () => {
  it('展示 API 返回的权限组名称，而不是始终显示无权限', () => {
    const wrapper = mountList([baseUser])

    expect(wrapper.text()).toContain('普通用户(user)')
    expect(wrapper.text()).not.toContain('userManagement.empty.noPermission')
  })

  it('没有权限组时回退到无权限文案', () => {
    const wrapper = mountList([{ ...baseUser, groupIds: [], groups: [], primaryGroupName: null }])

    expect(wrapper.text()).toContain('userManagement.empty.noPermission')
  })

  it('旧接口只返回 roleName 时继续显示旧角色名', () => {
    const wrapper = mountList([{
      ...baseUser,
      groupIds: [],
      groups: [],
      primaryGroupName: null,
      roleId: 1,
      roleName: '普通用户(legacy)',
    }])

    expect(wrapper.text()).toContain('普通用户(legacy)')
    expect(wrapper.text()).not.toContain('userManagement.empty.noPermission')
  })
})
