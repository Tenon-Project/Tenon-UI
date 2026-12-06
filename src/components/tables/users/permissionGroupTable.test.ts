import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  loadRoleList: vi.fn(),
}))

vi.mock('@/shared/api/permission', () => ({
  default: {
    load_role_list: (...args: any[]) => mocks.loadRoleList(...args),
  },
}))

import PermissionGroupTable from './permissionGroupTable.vue'

const stubs = {
  'v-text-field': { template: '<input />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-pagination': { template: '<nav />' },
}

describe('permissionGroupTable', () => {
  beforeEach(() => {
    mocks.loadRoleList.mockReset()
  })

  it('renders roles from the current response shape', async () => {
    mocks.loadRoleList.mockResolvedValue({
      data: {
        maxPage: 3,
        currentPage: 2,
        list: [
          { id: 7, name: '管理员' },
        ],
      },
    })

    const wrapper = mount(PermissionGroupTable, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.vm.maxPage).toBe(3)
    expect(wrapper.vm.currentPage).toBe(2)
    expect(wrapper.vm.list).toEqual([
      { id: 7, name: '管理员' },
    ])
    expect(wrapper.text()).toContain('管理员')
  })

  it('falls back to an empty list when loading fails', async () => {
    mocks.loadRoleList.mockRejectedValue(new Error('forbidden'))

    const wrapper = mount(PermissionGroupTable, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.vm.maxPage).toBe(0)
    expect(wrapper.vm.currentPage).toBe(1)
    expect(wrapper.vm.list).toEqual([])
  })

  it('normalizes the selected role id and emits numeric updates', async () => {
    mocks.loadRoleList.mockResolvedValue({
      data: {
        maxPage: 1,
        currentPage: 1,
        list: [
          { id: 7, name: '管理员' },
        ],
      },
    })

    const wrapper = mount(PermissionGroupTable, {
      props: {
        select: '7',
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.vm.select_copy).toBe(7)

    const radio = wrapper.find('input[type="radio"]')
    ;(radio.element as HTMLInputElement).value = '7'
    await radio.trigger('input')

    expect(wrapper.emitted('update')?.[0]).toEqual([7])
  })
})
