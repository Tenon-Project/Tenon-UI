import { describe, it, expect, vi, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(),
  logoutCurrentUser: vi.fn(async () => undefined),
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

vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn() } }))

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
  logoutCurrentUser: mocks.logoutCurrentUser,
}))

vi.mock('@/scripts/utils/webSocketUtil', () => ({
  withDownloadTicket: mocks.withDownloadTicket,
}))

vi.mock('@/components/header/HeaderAccountTools.vue', () => ({
  default: { template: '<button data-test="tools-stub" @click="$emit(&quot;pending&quot;, 3)" />' },
}))

import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { getUnreadCountApi } from '@/shared/api/message'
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
    emits: ['click'],
    template: '<button type="button" role="menuitem" @click="$emit(\'click\')"><slot name="prepend" /><span>{{ title }}</span><slot name="append" /></button>',
    props: ['title'],
  },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<span :data-icon="icon" />', props: ['icon', 'size'] },
}

function mountMenu() {
  return mount(UserInfoCard, {
    props: { previewState: {} },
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

  it('renders profile and logout without a duplicate messages entry', async () => {
    const wrapper = mountMenu()
    await nextTick()

    expect(wrapper.find('[aria-label="admin"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('admin')
    expect(wrapper.text()).toContain('个人信息')
    expect(wrapper.text()).not.toContain('消息')
    expect(wrapper.find('[data-test="user-info-logout-item"]').exists()).toBe(true)
    expect(wrapper.find('[data-model-value="false"]').exists()).toBe(true)
  })

  it('renders a generated avatar when the user has no uploaded avatar', async () => {
    const wrapper = mountMenu()
    await nextTick()

    expect(wrapper.find('.avatar').attributes('data-image')).toContain('data:image/svg+xml')
  })

  it('routes to profile when profile item is clicked', async () => {
    const wrapper = mountMenu()

    await wrapper.find('[data-test="user-info-profile-item"]').trigger('click')

    expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'userInfo' })
  })

  it('surfaces pending security approvals separately from notifications', async () => {
    const wrapper = mountMenu()
    await wrapper.find('[data-test="tools-stub"]').trigger('click')
    expect(wrapper.find('[data-content="3"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="user-info-guard-badge"]').attributes('data-model-value')).toBe('true')
  })

  it('does not subscribe to duplicate message notifications even when authenticated', async () => {
    mountLiveMenu()
    await nextTick()
    expect(getUnreadCountApi).not.toHaveBeenCalled()
    expect(mocks.createMessageNotificationStreamClient).not.toHaveBeenCalled()
  })

  it('logs out through the account menu', async () => {
    const wrapper = mountMenu()
    await wrapper.find('[data-test="user-info-logout-item"]').trigger('click')
    expect(mocks.logoutCurrentUser).toHaveBeenCalledTimes(1)
    expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'login' })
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
