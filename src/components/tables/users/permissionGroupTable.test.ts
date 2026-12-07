import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  listGroups: vi.fn(),
}))

vi.mock('@/shared/api/permission', () => ({
  default: {
    listGroups: (...args: any[]) => mocks.listGroups(...args),
  },
}))

import PermissionGroupTable from './permissionGroupTable.vue'

const stubs = {
  'v-text-field': { template: '<input />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-pagination': { template: '<nav />' },
}

const PaginationStub = {
  name: 'v-pagination',
  props: ['modelValue', 'length'],
  emits: ['update:modelValue'],
  template: '<button class="page-next" @click="$emit(\'update:modelValue\', 2)" />',
}

describe('permissionGroupTable', () => {
  beforeEach(() => {
    mocks.listGroups.mockReset()
  })

  it('renders roles from the current response shape', async () => {
    mocks.listGroups.mockResolvedValue({
      maxPage: 3,
      currentPage: 2,
      list: [
        { id: 7, name: '管理员' },
      ],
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
    mocks.listGroups.mockRejectedValue(new Error('forbidden'))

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
    mocks.listGroups.mockResolvedValue({
      maxPage: 1,
      currentPage: 1,
      list: [
        { id: 7, name: '管理员' },
      ],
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

  it('reloads the requested page from pagination', async () => {
    mocks.listGroups.mockResolvedValue({
      maxPage: 3,
      currentPage: 1,
      list: [],
    })

    const wrapper = mount(PermissionGroupTable, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: { ...stubs, 'v-pagination': PaginationStub },
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()
    mocks.listGroups.mockClear()

    await wrapper.find('.page-next').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.listGroups).toHaveBeenLastCalledWith('', 2, 20)
  })
})
