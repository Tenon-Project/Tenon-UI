import { describe, it, expect, vi, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(),
  busEmit: vi.fn(),
  busOn: vi.fn(),
  busOff: vi.fn(),
  tokenStorageGetAccess: vi.fn(),
  streamClient: {
    onEvent: vi.fn(),
    connect: vi.fn(),
    close: vi.fn(),
  },
  createMessageNotificationStreamClient: vi.fn(),
  refreshCurrentUser: vi.fn(async () => undefined),
  withDownloadTicket: vi.fn(async (url: string) => url),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.routerPush }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => ({
      'header.user.info': '个人信息',
      'header.user.messages': '消息',
      'header.user.newMessage': '您有一条新消息',
    }[key] || key),
  }),
}))

vi.mock('vue3-eventbus', () => ({
  default: {
    emit: mocks.busEmit,
    on: mocks.busOn,
    off: mocks.busOff,
  },
}))

vi.mock('@/scripts/utils/notice', () => ({
  default: { info: vi.fn() },
}))

vi.mock('@/scripts/utils/format', () => ({
  default: {
    maximumNumber: (value: number) => value,
  },
}))

vi.mock('@/shared/api/message', () => ({
  getUnreadCountApi: vi.fn(async () => ({ data: 0 })),
}))

vi.mock('@/shared/realtime/messageNotificationStream', () => ({
  createMessageNotificationStreamClient: mocks.createMessageNotificationStreamClient,
}))

vi.mock('@/shared/auth/tokenStorage', () => ({
  tokenStorage: {
    getAccess: mocks.tokenStorageGetAccess,
  },
}))

vi.mock('@/shared/api/paths', () => ({
  apiUsersPath: (path: string) => `/api/users${path}`,
}))

vi.mock('@/shared/session/user', () => ({
  currentUserSnapshot: () => ({
    avatar: null,
    realName: '',
    userName: 'admin',
  }),
  refreshCurrentUser: mocks.refreshCurrentUser,
}))

vi.mock('@/scripts/utils/webSocketUtil', () => ({
  withDownloadTicket: mocks.withDownloadTicket,
}))

import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import UserInfoCard from '@/components/header/userInfoCard.vue'
import bus_constant from '@/scripts/constant/bus_constant'

const stubs = {
  'v-menu': {
    template: '<div><slot name="activator" :props="{}" /><div data-test="menu-content"><slot /></div></div>',
  },
  'v-btn': {
    template: '<button :aria-label="ariaLabel" @click="$emit(\'click\')"><slot name="prepend" /><slot /></button>',
    props: ['ariaLabel', 'size', 'variant'],
  },
  'v-badge': {
    template: '<span class="badge" :data-content="content" :data-model-value="modelValue"><slot />{{ content }}</span>',
    props: ['content', 'modelValue', 'dot', 'color', 'location', 'offsetX', 'offsetY', 'inline'],
  },
  'v-avatar': {
    template: '<span class="avatar" :data-image="image"><slot /></span>',
    props: ['image', 'size'],
  },
  'v-list': {
    template: '<div role="menu"><slot /></div>',
    props: ['density', 'minWidth'],
  },
  'v-list-item': {
    template: '<button type="button" role="menuitem" @click="$emit(\'click\')"><slot name="prepend" /><span>{{ title }}</span><slot name="append" /></button>',
    props: ['title'],
  },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<span :data-icon="icon" />', props: ['icon', 'size'] },
}

function mountMenu(unread = 12) {
  return mount(UserInfoCard, {
    props: { previewState: { unread } },
    global: {
      stubs,
      mocks: {
        $user: { userName: 'admin' },
      },
    },
  })
}

function mountLiveMenu() {
  return mount(UserInfoCard, {
    global: {
      stubs,
      mocks: {
        $user: { userName: 'admin' },
      },
    },
  })
}

describe('userInfoCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tokenStorageGetAccess.mockReturnValue('access-token')
    mocks.streamClient.onEvent.mockReset()
    mocks.streamClient.connect.mockReset()
    mocks.streamClient.close.mockReset()
    mocks.createMessageNotificationStreamClient.mockReset()
    mocks.createMessageNotificationStreamClient.mockReturnValue(mocks.streamClient)
  })

  it('renders user menu entries and unread badge', async () => {
    const wrapper = mountMenu()
    await nextTick()

    expect(wrapper.find('[aria-label="admin"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('admin')
    expect(wrapper.text()).toContain('个人信息')
    expect(wrapper.text()).toContain('消息')
    expect(wrapper.find('[data-content="12"]').exists()).toBe(true)
  })

  it('renders a generated avatar when the user has no uploaded avatar', async () => {
    const wrapper = mountMenu(0)
    await nextTick()

    expect(wrapper.find('.avatar').attributes('data-image')).toContain('data:image/svg+xml')
  })

  it('routes to profile when profile item is clicked', async () => {
    const wrapper = mountMenu()

    await wrapper.find('[data-test="user-info-profile-item"]').trigger('click')

    expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'userInfo' })
  })

  it('routes to messages and emits bus event when message item is clicked', async () => {
    const wrapper = mountMenu()

    await wrapper.find('[data-test="user-info-message-item"]').trigger('click')

    expect(mocks.busEmit).toHaveBeenCalledWith(bus_constant.TO_MESSAGE)
    expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'message' })
  })

  it('does not render unread badge when unread count is empty', async () => {
    const wrapper = mountMenu(0)
    await nextTick()

    expect(wrapper.find('[data-content="12"]').exists()).toBe(false)
  })

  it('does not connect message stream without an access token', async () => {
    mocks.tokenStorageGetAccess.mockReturnValue(null)

    mountLiveMenu()
    await nextTick()

    expect(mocks.createMessageNotificationStreamClient).not.toHaveBeenCalled()
  })

  it('connects message stream when an access token exists', async () => {
    mountLiveMenu()
    await nextTick()

    expect(mocks.createMessageNotificationStreamClient).toHaveBeenCalledTimes(1)
    expect(mocks.streamClient.onEvent).toHaveBeenCalled()
    expect(mocks.streamClient.connect).toHaveBeenCalled()
  })

  it('refreshes the displayed avatar after avatar upload events', async () => {
    const handlers: Record<string, () => Promise<void> | void> = {}
    mocks.busOn.mockImplementation((event: string, handler: () => Promise<void> | void) => {
      handlers[event] = handler
    })
    mocks.withDownloadTicket.mockResolvedValueOnce('/api/users/me/avatar?download_ticket=uploaded')
    const wrapper = mountLiveMenu()
    await nextTick()

    await handlers[bus_constant.UPDATE_AVATAR]?.()
    await nextTick()

    expect(mocks.refreshCurrentUser).toHaveBeenCalledTimes(1)
    expect(mocks.withDownloadTicket).toHaveBeenCalledWith(expect.stringContaining('/api/users/me/avatar?v='))
    expect(wrapper.find('.avatar').attributes('data-image')).toBe('/api/users/me/avatar?download_ticket=uploaded')
  })
})
