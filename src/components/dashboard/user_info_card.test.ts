import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  getInfoApi: vi.fn(),
  withDownloadTicket: vi.fn(),
}))

vi.mock('@/shared/api/users', () => ({
  getInfoApi: (...args: any[]) => mocks.getInfoApi(...args),
}))

vi.mock('@/scripts/utils/webSocketUtil', () => ({
  withDownloadTicket: (...args: any[]) => mocks.withDownloadTicket(...args),
}))

import UserInfoCard from './user_info_card.vue'

const stubs = {
  'v-avatar': { template: '<span class="dashboard-avatar" :data-image="image"></span>', props: ['image', 'size'] },
  'v-btn': {
    template: '<button><slot /></button>',
  },
}

describe('user_info_card', () => {
  beforeEach(() => {
    mocks.getInfoApi.mockReset()
    mocks.withDownloadTicket.mockReset()
  })

  it('renders a generated avatar when the current user has no uploaded avatar', async () => {
    mocks.getInfoApi.mockResolvedValue({
      data: {
        userName: 'admin',
        group: 'ops',
        avatar: null,
      },
    })

    const wrapper = mount(UserInfoCard, {
      global: {
        mocks: {
          $t: (key: string) => key,
          $router: {
            push: vi.fn(),
          },
        },
        stubs: {
          ...stubs,
          'v-card': true,
          'v-card-text': true,
        },
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(mocks.withDownloadTicket).not.toHaveBeenCalled()
    expect(wrapper.find('.dashboard-avatar').attributes('data-image')).toContain('data:image/svg+xml')
  })

  it('fills the uploaded avatar after the signed URL resolves', async () => {
    let resolveTicket!: (value: string) => void
    const ticketPromise = new Promise<string>((resolve) => {
      resolveTicket = resolve
    })

    mocks.getInfoApi.mockResolvedValue({
      data: {
        userName: 'admin',
        group: 'ops',
        avatar: 'uploaded-avatar-hash',
      },
    })
    mocks.withDownloadTicket.mockReturnValue(ticketPromise)

    const wrapper = mount(UserInfoCard, {
      global: {
        mocks: {
          $t: (key: string) => key,
          $router: {
            push: vi.fn(),
          },
        },
        stubs: {
          ...stubs,
          'v-card': true,
          'v-card-text': true,
        },
      },
    })

    expect(wrapper.vm.avatarUrl).toBe('')

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.withDownloadTicket).toHaveBeenCalledWith(expect.stringContaining('/api/users/me/avatar?v='))
    resolveTicket('/api/users/me/avatar?download_ticket=test-ticket')

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.vm.avatarUrl).toBe('/api/users/me/avatar?download_ticket=test-ticket')
  })
})
