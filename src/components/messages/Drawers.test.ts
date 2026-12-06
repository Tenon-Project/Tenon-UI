import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  getListApi: vi.fn(),
  deleteAllApi: vi.fn(),
  readAllApi: vi.fn(),
  busOn: vi.fn(),
  busOff: vi.fn(),
  busEmit: vi.fn(),
  showApiSuccess: vi.fn(),
}))

vi.mock('@/shared/api/message', () => ({
  getListApi: (...args: any[]) => mocks.getListApi(...args),
  deleteAllApi: (...args: any[]) => mocks.deleteAllApi(...args),
  readAllApi: (...args: any[]) => mocks.readAllApi(...args),
}))

vi.mock('vue3-eventbus', () => ({
  default: {
    on: (...args: any[]) => mocks.busOn(...args),
    off: (...args: any[]) => mocks.busOff(...args),
    emit: (...args: any[]) => mocks.busEmit(...args),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: (...args: any[]) => mocks.showApiSuccess(...args),
  },
}))

vi.mock('@/scripts/utils/confirmDialog', () => ({
  default: vi.fn(),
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

import MessagesDrawers from './Drawers.vue'

const stubs = {
  'v-navigation-drawer': { template: '<aside><slot /></aside>' },
  'v-row': { template: '<div><slot /></div>' },
  'v-col': { template: '<div><slot /></div>' },
  'v-btn-toggle': { template: '<div><slot /></div>' },
  'v-list': { template: '<div><slot /></div>' },
  'v-list-item': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-tooltip': {
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
  },
  'v-btn': {
    props: ['value', 'icon', 'disabled'],
    template: '<button :value="value" :disabled="disabled" v-bind="$attrs" @click="$emit(\'click\')"><slot />{{ icon }}</button>',
  },
  'v-text-field': {
    props: ['modelValue'],
    template: '<input data-testid="message-search" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-badge': { template: '<span><slot /></span>' },
  'v-icon': { template: '<i><slot /></i>' },
  'v-pagination': { template: '<nav />' },
  MTable: {
    props: ['list', 'total', 'currentPage'],
    template: '<div data-testid="table">{{ list.length }}|{{ total }}|{{ currentPage }}</div>',
  },
}

describe('messages/Drawers', () => {
  beforeEach(() => {
    mocks.getListApi.mockReset()
    mocks.deleteAllApi.mockReset()
    mocks.readAllApi.mockReset()
    mocks.busOn.mockReset()
    mocks.busOff.mockReset()
    mocks.busEmit.mockReset()
    mocks.showApiSuccess.mockReset()
  })

  it('normalizes the message list response and keeps the drawer render stable', async () => {
    mocks.getListApi.mockResolvedValue({
      status: 1,
      message: '',
      data: {
        list: [
          {
            id: 1,
            title: 'hello',
            read: false,
            createTime: '2026-05-25 23:20:00',
          },
        ],
        maxPage: 4,
        read: 2,
        total: 3,
        unread: 1,
      },
    })

    const wrapper = mount(MessagesDrawers, {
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

    expect(wrapper.text()).toContain('(3)')
    expect(wrapper.text()).toContain('(1)')
    expect(wrapper.get('[data-testid="table"]').text()).toBe('1|4|1')
    expect(wrapper.emitted('select')?.[0]).toEqual([1])
    expect(mocks.busEmit).not.toHaveBeenCalledWith('update:Unread')
    expect(mocks.getListApi).toHaveBeenCalled()
  })

  it('unregisters global message listeners when unmounted', async () => {
    mocks.getListApi.mockResolvedValue({
      status: 1,
      message: '',
      data: {list: [], maxPage: 1, read: 0, total: 0, unread: 0},
    })

    const wrapper = mount(MessagesDrawers, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await nextTick()
    expect(mocks.busOn).toHaveBeenCalledTimes(2)

    wrapper.unmount()

    expect(mocks.busOff).toHaveBeenCalledTimes(2)
    expect(mocks.busOff.mock.calls.map((call) => call[0])).toEqual(
      mocks.busOn.mock.calls.map((call) => call[0]),
    )
    expect(mocks.busOff.mock.calls.map((call) => call[1])).toEqual(
      mocks.busOn.mock.calls.map((call) => call[1]),
    )
  })

  it('refreshes unread badge after marking messages read', async () => {
    mocks.getListApi.mockResolvedValue({
      status: 1,
      message: '',
      data: { list: [], maxPage: 1, read: 0, total: 1, unread: 1 },
    })
    mocks.readAllApi.mockResolvedValue({ status: 1, message: 'ok' })

    const wrapper = mount(MessagesDrawers, {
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
    await wrapper.get('button[aria-label="messages.tooltips.markAllRead"]').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.showApiSuccess).toHaveBeenCalledWith(null, expect.anything(), 'api.message.readAll')
    expect(mocks.busEmit).toHaveBeenCalledWith('update:Unread')
  })

  it('updates an item as read only after the detail request confirms it', async () => {
    mocks.getListApi.mockResolvedValue({
      status: 1,
      message: '',
      data: { list: [{ id: 1, title: 'notice', read: false, createTime: '2026-01-01' }], maxPage: 1, read: 0, total: 1, unread: 1 },
    })
    const wrapper = mount(MessagesDrawers, {
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await nextTick()
    await Promise.resolve()

    expect((wrapper.vm as any).data.unread).toBe(1)
    ;(wrapper.vm as any).markRead(1)

    expect((wrapper.vm as any).data.unread).toBe(0)
    expect((wrapper.vm as any).data.list[0].read).toBe(true)
  })

  it('searches messages by keyword after input debounce', async () => {
    vi.useFakeTimers()
    try {
      mocks.getListApi.mockResolvedValue({
        status: 1,
        message: '',
        data: { list: [], maxPage: 1, read: 0, total: 0, unread: 0 },
      })

      const wrapper = mount(MessagesDrawers, {
        global: {
          mocks: {
            $t: (key: string) => key,
          },
          stubs,
        },
      })

      await nextTick()
      await Promise.resolve()
      mocks.getListApi.mockClear()

      await wrapper.get('[data-testid="message-search"]').setValue('CPU')
      vi.advanceTimersByTime(350)
      await Promise.resolve()
      await nextTick()

      expect(mocks.getListApi).toHaveBeenCalledWith(expect.objectContaining({
        currentPage: 1,
        keyword: 'CPU',
        method: 'all',
      }))
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders compact icon actions with stable accessible labels', async () => {
    mocks.getListApi.mockResolvedValue({
      status: 1,
      message: '',
      data: { list: [], maxPage: 1, read: 2, total: 3, unread: 1 },
    })

    const wrapper = mount(MessagesDrawers, {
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

    expect(wrapper.get('button[aria-label="messages.tooltips.markAllRead"]').text()).toContain('mdi-email-check-outline')
    expect(wrapper.get('button[aria-label="messages.tooltips.deleteRead"]').text()).toContain('mdi-trash-can-outline')
  })
})
