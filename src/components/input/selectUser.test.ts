import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getUserList: vi.fn(),
  getUserInfo: vi.fn(),
}))

vi.mock('@/shared/api/users', () => ({
  default: {
    getUserList: (...args: unknown[]) => mocks.getUserList(...args),
    getUserInfo: (...args: unknown[]) => mocks.getUserInfo(...args),
  },
}))

import SelectUser from './selectUser.vue'

describe('selectUser', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getUserList.mockResolvedValue({ data: { list: [] } })
  })

  it('does not allow a stale lookup to overwrite the newest user options', async () => {
    const wrapper = mount(SelectUser, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: { 'v-autocomplete': { template: '<div />' } },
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
    vm.getUserList('old')
    vm.getUserList('new')
    resolveNewer({ data: { list: [{ id: 2, userName: 'new-user' }] } })
    await flushPromises()
    resolveOlder({ data: { list: [{ id: 1, userName: 'old-user' }] } })
    await flushPromises()

    expect(vm.userListData).toEqual([{ id: 2, userName: 'new-user' }])
  })
})
