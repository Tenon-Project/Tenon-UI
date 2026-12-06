import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  getByIdApi: vi.fn(),
  deleteByIdApi: vi.fn(),
  confirmDialog: vi.fn(),
  showApiSuccess: vi.fn(),
  getList: vi.fn(),
  refreshAndSelectFirst: vi.fn(),
  markRead: vi.fn(),
}))

vi.mock('@/shared/api/message', () => ({
  getByIdApi: (...args: any[]) => mocks.getByIdApi(...args),
  deleteByIdApi: (...args: any[]) => mocks.deleteByIdApi(...args),
}))

vi.mock('@/scripts/utils/confirmDialog', () => ({
  default: (...args: any[]) => mocks.confirmDialog(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: (...args: any[]) => mocks.showApiSuccess(...args),
  },
}))

vi.mock('@/components/messages/Drawers.vue', () => ({
  default: {
    name: 'MessagesDrawersStub',
    emits: ['select', 'deleteAll'],
    mounted(this: any) {
      this.$emit('select', 42)
    },
    methods: {
      getList: (...args: any[]) => mocks.getList(...args),
      refreshAndSelectFirst: (...args: any[]) => mocks.refreshAndSelectFirst(...args),
      markRead: (...args: any[]) => mocks.markRead(...args),
    },
    template: '<div />',
  },
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
      locale: { value: 'zh-CN' },
    }),
  }
})

import MessageDetailed from './MessageDetailed.vue'

const stubs = {
  'v-card': { template: '<section><slot /></section>' },
  'v-tooltip': {
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
  },
  'v-btn': {
    props: ['to'],
    emits: ['click'],
    template: '<button :data-to="to" @click="$emit(\'click\')"><slot /></button>',
  },
  'v-icon': { template: '<i />' },
}

const detailPayload = (overrides: Record<string, unknown> = {}) => ({
  id: 42,
  title: '训练任务指标长期未变化',
  content: '训练任务 abc 已运行 600 秒，未检测到新的训练指标。',
  linkUrl: '',
  linkLabel: '',
  createTime: '2026-11-08T12:00:00+00:00',
  read: true,
  ...overrides,
})

describe('MessageDetailed', () => {
  beforeEach(() => {
    mocks.getByIdApi.mockReset()
    mocks.deleteByIdApi.mockReset()
    mocks.confirmDialog.mockReset()
    mocks.showApiSuccess.mockReset()
    mocks.getList.mockReset()
    mocks.refreshAndSelectFirst.mockReset()
    mocks.markRead.mockReset()
  })

  it('renders the structured detail as plain text without the email template', async () => {
    mocks.getByIdApi.mockResolvedValue({
      status: 1,
      message: '',
      data: detailPayload(),
    })

    const wrapper = mount(MessageDetailed, {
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

    const html = wrapper.html()
    expect(html).toContain('训练任务指标长期未变化')
    expect(html).toContain('训练任务 abc 已运行 600 秒')
    expect(html).not.toContain('温馨提醒')
    expect(wrapper.find('.message-detail__body').text()).toContain('训练任务 abc')
    expect(mocks.getByIdApi).toHaveBeenCalledWith(42)
    expect(mocks.markRead).toHaveBeenCalledWith(42)
  })

  it('renders a navigation button when the message carries a site link', async () => {
    mocks.getByIdApi.mockResolvedValue({
      status: 1,
      message: '',
      data: detailPayload({
        linkUrl: '/plugins/sample-plugin/jobs/abc',
        linkLabel: 'Open job',
      }),
    })

    const wrapper = mount(MessageDetailed, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    const linkButton = wrapper.find('.message-detail__action button')
    expect(linkButton.exists()).toBe(true)
    expect(linkButton.attributes('data-to')).toBe('/plugins/sample-plugin/jobs/abc')
    expect(linkButton.text()).toBe('Open job')
  })

  it('falls back to the localized label when a link has no label', async () => {
    mocks.getByIdApi.mockResolvedValue({
      status: 1,
      message: '',
      data: detailPayload({ linkUrl: '/nodes/abc', linkLabel: '' }),
    })

    const wrapper = mount(MessageDetailed, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    const linkButton = wrapper.find('.message-detail__action button')
    expect(linkButton.exists()).toBe(true)
    expect(linkButton.text()).toBe('messages.actions.openTarget')
  })

  it('does not render a navigation button for messages without a link', async () => {
    mocks.getByIdApi.mockResolvedValue({
      status: 1,
      message: '',
      data: detailPayload(),
    })

    const wrapper = mount(MessageDetailed, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.find('.message-detail__action').exists()).toBe(false)
  })

  it('does not mark a message read locally when its server-side detail request fails', async () => {
    mocks.getByIdApi.mockRejectedValue(new Error('transport failure'))

    mount(MessageDetailed, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })
    await nextTick()
    await Promise.resolve()

    expect(mocks.markRead).not.toHaveBeenCalled()
  })

  it('shows an error state instead of the empty state when the detail request fails', async () => {
    mocks.getByIdApi.mockRejectedValue(new Error('transport failure'))

    const wrapper = mount(MessageDetailed, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.html()).toContain('messages.errors.loadFailedTitle')
    expect(wrapper.html()).not.toContain('messages.empty.title')
  })

  it('drops an off-site link that bypassed backend validation', async () => {
    mocks.getByIdApi.mockResolvedValue({
      status: 1,
      message: '',
      data: detailPayload({ linkUrl: '//evil.example.com/x', linkLabel: 'go' }),
    })

    const wrapper = mount(MessageDetailed, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    expect(wrapper.find('.message-detail__action').exists()).toBe(false)
  })

  it('refreshes and selects the next message after deleting the current message', async () => {
    mocks.getByIdApi.mockResolvedValue({
      status: 1,
      message: '',
      data: detailPayload(),
    })
    mocks.deleteByIdApi.mockResolvedValue({ status: 1, message: 'ok' })
    mocks.confirmDialog.mockImplementation((_title, _text, callback) => callback())

    const wrapper = mount(MessageDetailed, {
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
    await wrapper.find('button').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.deleteByIdApi).toHaveBeenCalledWith(42)
    expect(mocks.refreshAndSelectFirst).toHaveBeenCalledTimes(1)
    expect(mocks.getList).not.toHaveBeenCalled()
  })
})
