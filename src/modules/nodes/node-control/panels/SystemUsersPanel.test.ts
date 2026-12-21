/**
 * SystemUsersPanel 测试。
 *
 * 用 axios stub 拦截 API 模块；面板挂载后断言权限驱动的可见性、
 * 加载/空/错误状态与操作对话框行为。
 */
import { mount, flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { createVuetify } from 'vuetify'
import en from '@/i18n/locales/en'

const translatedKeys = vi.hoisted(() => new Set<string>())

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, unknown>) => {
        translatedKeys.add(key)
        if (!params) return key
        const suffix = Object.entries(params)
          .map(([name, value]) => `${name}=${String(value)}`)
          .join(',')
        return `${key}(${suffix})`
      },
    }),
  }
})

const querySystemUsersApi = vi.fn()
const createSystemUserApi = vi.fn()
const getSystemUserOperationApi = vi.fn()
const updateSystemUserApi = vi.fn()
const deleteSystemUserApi = vi.fn()
const cleanupSystemUsersApi = vi.fn()

vi.mock('@/shared/api/node_manager', () => ({
  querySystemUsersApi: (...args: unknown[]) => querySystemUsersApi(...args),
  createSystemUserApi: (...args: unknown[]) => createSystemUserApi(...args),
  updateSystemUserApi: (...args: unknown[]) => updateSystemUserApi(...args),
  deleteSystemUserApi: (...args: unknown[]) => deleteSystemUserApi(...args),
  cleanupSystemUsersApi: (...args: unknown[]) => cleanupSystemUsersApi(...args),
  getSystemUserOperationApi: (...args: unknown[]) => getSystemUserOperationApi(...args),
  listSystemUserOperationsApi: () => Promise.resolve({ data: { data: { operations: [] } } }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: vi.fn(),
    showError: vi.fn(),
    showWarning: vi.fn(),
  },
}))

import SystemUsersPanel from './SystemUsersPanel.vue'

const vuetify = createVuetify()

const stubs = {
  // VDialog / VNavigationDrawer 依赖真实 visualViewport 或 VApp 布局，happy-dom 不提供；只替换浮层容器。
  'v-dialog': {
    props: ['modelValue'],
    template: '<section v-if="modelValue" data-testid="dialog"><slot /></section>',
  },
  'v-navigation-drawer': {
    props: ['modelValue'],
    template: '<aside v-if="modelValue" data-testid="drawer"><slot /></aside>',
  },
  'v-menu': {
    props: [],
    template: '<div data-testid="menu"><slot name="activator" /><slot /></div>',
  },
  'node-offline-overlay': {
    props: ['flag'],
    template: '<div v-if="flag" data-test="system-users-offline" />',
  },
}

const USERS = [
  {
    username: 'smu-abc', uid: 1501, group_name: 'smu-abc', shell: '/usr/sbin/nologin',
    home: '/data/managed_users/x/home', extra_groups: [], locked: false, source: 'managed',
    kind: 'platform', tags: ['temp:platform'], owner_plugin_id: 'sample-owner-plugin',
    status: 'idle', quota_bytes: 0, quota_enforced: false, quota_used_bytes: 1024,
    active_refs: 0, last_active_at: 1700000000, created_by: 'plugin:x', note: '',
  },
  {
    username: 'root', uid: 0, group_name: 'root', shell: '/bin/bash',
    home: '/root', extra_groups: [], locked: false, source: 'system',
    kind: '', tags: [], owner_plugin_id: '', status: '', quota_bytes: 0,
    quota_enforced: false, quota_used_bytes: null, active_refs: 0,
    last_active_at: null, created_by: '', note: '',
  },
]

const apiPayload = (users: typeof USERS, extra: Record<string, unknown> = {}) => ({
  status: 1,
  data: { operation_id: 'op-1', status: 'succeeded', result: { users, total: users.length, ...extra } },
})

const mountPanel = () => mount(SystemUsersPanel, {
  props: { nodeUuid: 'node-1', online: true, effectivePermissions: ['*'] },
  global: { plugins: [vuetify], stubs },
})

/** 轮询每秒一次；用 vi.waitFor 等待断言成立（vitest 默认 1s 间隔会重试）。 */
const waitFor = async (fn: () => boolean) => {
  await vi.waitFor(() => { expect(fn()).toBe(true) }, { timeout: 8000, interval: 200 })
}

describe('SystemUsersPanel', () => {
  it('hides write controls from users with view permission only', async () => {
    const wrapper = mountPanel()
    await wrapper.setProps({ effectivePermissions: ['node.system_user.view'] })
    await flushPromises()
    expect(wrapper.find('[data-test="system-users-create"]').exists()).toBe(false)
    wrapper.unmount()
  })
  beforeEach(() => {
    vi.clearAllMocks()
    translatedKeys.clear()
    querySystemUsersApi.mockResolvedValue(apiPayload(USERS))
    getSystemUserOperationApi.mockResolvedValue(apiPayload(USERS))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('renders managed and system rows after polling completes', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await waitFor(() => wrapper.findAll('[data-test="system-users-row"]').length === 2)
    expect(wrapper.text()).toContain('smu-abc')
    expect(wrapper.text()).toContain('root')
  })

  it('keeps delete controls away from system users', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await waitFor(() => wrapper.find('[data-test="system-users-edit-smu-abc"]').exists())
    expect(wrapper.find('[data-test="system-users-edit-root"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="system-users-more-root"]').exists()).toBe(false)
  })

  it('resolves rendered system user labels from the real locale dictionary', async () => {
    const wrapper = mountPanel()
    await waitFor(() => wrapper.text().includes('smu-abc'))
    await wrapper.find('[data-test="system-users-create"]').trigger('click')
    const keys = [...translatedKeys].filter(key => key.includes('systemUsers'))
    expect(keys.length).toBeGreaterThan(10)
    for (const key of keys) {
      let value: unknown = en
      for (const part of key.split('.')) {
        value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined
      }
      expect(typeof value, key).toBe('string')
    }
    expect(en.node.control.systemUsers.status.deleting).toBe('Deleting')
    wrapper.unmount()
  })

  it('shows error state when the query operation fails', async () => {
    getSystemUserOperationApi.mockResolvedValue({
      data: { operation_id: 'op-1', status: 'failed', error_message: 'boom' },
    })
    const wrapper = mountPanel()
    await flushPromises()
    await waitFor(() => wrapper.find('[data-test="system-users-error"]').exists())
  })

  it('shows empty state when the node reports no users', async () => {
    querySystemUsersApi.mockResolvedValue(apiPayload([]))
    getSystemUserOperationApi.mockResolvedValue(apiPayload([]))
    const wrapper = mountPanel()
    await flushPromises()
    await waitFor(() => wrapper.find('[data-test="system-users-empty"]').exists())
  })

  it('sends create payload with allowlisted fields only', async () => {
    createSystemUserApi.mockResolvedValue({
      data: { operation_id: 'op-2', status: 'sent' },
    })
    getSystemUserOperationApi.mockResolvedValue(apiPayload(USERS))
    const wrapper = mountPanel()
    await flushPromises()

    await wrapper.find('[data-test="system-users-create"]').trigger('click')
    await wrapper.find('[data-test="system-users-create-username"] input').setValue('trainer01')
    await wrapper.find('[data-test="system-users-create-submit"]').trigger('click')
    await waitFor(() => createSystemUserApi.mock.calls.length > 0)

    expect(createSystemUserApi).toHaveBeenCalledTimes(1)
    const payload = createSystemUserApi.mock.calls[0][1] as Record<string, unknown>
    expect(payload.username).toBe('trainer01')
    expect(payload.shell).toBe('/usr/sbin/nologin')
    expect(payload.node_uuid).toBe('node-1')
    expect(payload.idempotency_key).toBeTruthy()
    // 未知字段必须不存在
    expect(Object.keys(payload).every((k) => [
      'node_uuid', 'username', 'shell', 'extra_groups', 'tags',
      'create_home', 'note', 'idempotency_key',
    ].includes(k))).toBe(true)
    wrapper.unmount()
  })

  it('ignores an older query when the node changes', async () => {
    let completeOld: ((value: ReturnType<typeof apiPayload>) => void) | undefined
    querySystemUsersApi.mockImplementationOnce(() => new Promise(resolve => { completeOld = resolve }))
    querySystemUsersApi.mockResolvedValue(apiPayload(USERS, {}))
    const wrapper = mountPanel()
    await flushPromises()
    const oldSignal = querySystemUsersApi.mock.calls[0][2] as AbortSignal
    await wrapper.setProps({ nodeUuid: 'node-2' })
    await waitFor(() => wrapper.text().includes('smu-abc'))
    expect(oldSignal.aborted).toBe(true)
    completeOld?.(apiPayload([{ ...USERS[0], username: 'stale-user' }]))
    await flushPromises()
    expect(wrapper.text()).not.toContain('stale-user')
    expect(getSystemUserOperationApi.mock.calls.every(args => args[0] === 'node-2')).toBe(true)
    wrapper.unmount()
  })

  it('aborts an unfinished operation and never polls again after unmount', async () => {
    vi.useFakeTimers()
    let completeRequest: ((value: ReturnType<typeof apiPayload>) => void) | undefined
    getSystemUserOperationApi.mockImplementation(() => new Promise(resolve => { completeRequest = resolve }))
    const wrapper = mountPanel()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(1000)
    expect(getSystemUserOperationApi).toHaveBeenCalledTimes(1)
    const signal = getSystemUserOperationApi.mock.calls[0][2] as AbortSignal
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    completeRequest?.(apiPayload(USERS))
    await flushPromises()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(getSystemUserOperationApi).toHaveBeenCalledTimes(1)
  })

  it('pauses operation requests while hidden and resumes when visible', async () => {
    vi.useFakeTimers()
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const wrapper = mountPanel()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(getSystemUserOperationApi).not.toHaveBeenCalled()
    visibility.mockReturnValue('visible')
    await vi.advanceTimersByTimeAsync(1000)
    expect(getSystemUserOperationApi).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('smu-abc')
    wrapper.unmount()
  })

  it('backs off transient operation failures before retrying', async () => {
    vi.useFakeTimers()
    getSystemUserOperationApi.mockRejectedValueOnce(new Error('network unavailable'))
    const wrapper = mountPanel()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(1000)
    expect(getSystemUserOperationApi).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1599)
    expect(getSystemUserOperationApi).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(getSystemUserOperationApi).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('smu-abc')
    wrapper.unmount()
  })

  it('shows offline overlay explicitly when node is offline', async () => {
    const wrapper = mount(SystemUsersPanel, {
      props: { nodeUuid: 'node-1', online: false, effectivePermissions: ['*'] },
      global: { plugins: [vuetify], stubs },
    })
    await flushPromises()
    expect(wrapper.find('[data-test="system-users-offline"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="system-users-empty"]').exists()).toBe(false)
    expect(querySystemUsersApi).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('opens read-only detail drawer on row click and supports header select-all for managed users', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await waitFor(() => wrapper.findAll('[data-test="system-users-row"]').length === 2)

    await wrapper.findAll('[data-test="system-users-row"]')[0].trigger('click')
    expect(wrapper.find('[data-testid="drawer"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="drawer"]').text()).toContain('/data/managed_users/x/home')
    expect(wrapper.find('[data-testid="drawer"]').text()).toContain('sample-owner-plugin')

    const selectAll = wrapper.find('[data-test="system-users-select-all"] input')
    expect(selectAll.exists()).toBe(true)
    await selectAll.setValue(true)
    expect(wrapper.find('[data-test="system-users-batch-cleanup"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
