import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AccessLog from './accessLog.vue'
import SystemLog from './systemLog.vue'
import FileChangeLog from './fileChangeLog.vue'
import UserSessionLog from './userSessionLog.vue'
import NodeSessionLog from './nodeSessionLog.vue'

const mocks = vi.hoisted(() => ({
  loadAccessLog: vi.fn(),
  loadSystemLog: vi.fn(),
  loadFileChangeLog: vi.fn(),
  loadUserSessionLog: vi.fn(),
  loadNodeSessionLog: vi.fn(),
  loadAuditRegistry: vi.fn(),
  copyText: vi.fn(),
}))

vi.mock('@/shared/api/audit/access_log', () => ({
  default: {
    load_access_log: (...args: any[]) => mocks.loadAccessLog(...args),
  },
}))

vi.mock('@/shared/api/audit/system_log', () => ({
  default: {
    load_system_log: (...args: any[]) => mocks.loadSystemLog(...args),
  },
}))

vi.mock('@/shared/api/audit/file_change_log', () => ({
  default: {
    load_file_change_log: (...args: any[]) => mocks.loadFileChangeLog(...args),
  },
}))

vi.mock('@/shared/api/audit/user_session_log', () => ({
  getListApi: (...args: any[]) => mocks.loadUserSessionLog(...args),
}))

vi.mock('@/shared/api/audit/node_session_log', () => ({
  getListApi: (...args: any[]) => mocks.loadNodeSessionLog(...args),
}))

vi.mock('@/shared/api/audit/operation_log', () => ({
  default: {
    loadAuditRegistry: (...args: any[]) => mocks.loadAuditRegistry(...args),
  },
}))

vi.mock('@/scripts/utils/outUtil', () => ({
  default: {
    copyText: (...args: any[]) => mocks.copyText(...args),
  },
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

const stubs = {
  ToolsSelectBar: {
    props: ['modelValue', 'options'],
    emits: ['option:click', 'search:input'],
    template: `
      <div>
        <span data-testid="filter-props">{{ options.map((item) => item.prop).join(',') }}</span>
        <span data-testid="filter-types">{{ options.map((item) => item.prop + ':' + item.type).join(',') }}</span>
        <span data-testid="filter-options">{{ options.flatMap((item) => (item.optional || []).map((option) => option.label + '=' + option.value)).join('|') }}</span>
        <button data-testid="filter-change" @click="$emit('option:click', { prop: 'user', value: 'admin', type: 'text' })" />
      </div>
    `,
  },
  NotData: {
    template: '<div data-testid="empty" />',
  },
  'not-data': {
    template: '<div data-testid="empty" />',
  },
  'v-table': {
    template: '<table><slot /></table>',
  },
  'v-pagination': {
    template: '<nav />',
  },
  'v-chip': {
    template: '<span><slot /></span>',
  },
  'v-icon': {
    template: '<i />',
  },
  'v-btn': {
    template: '<button @click="$emit(\'click\')"><slot /></button>',
  },
  'v-row': {
    template: '<div><slot /></div>',
  },
  'v-col': {
    template: '<div><slot /></div>',
  },
  'v-tabs': {
    template: '<div><slot /></div>',
  },
  'v-tab': {
    template: '<button><slot /></button>',
  },
  'v-tabs-window': {
    template: '<div><slot /></div>',
  },
  'v-tabs-window-item': {
    template: '<div><slot /></div>',
  },
  'v-tooltip': {
    template: '<span><slot name="activator" :props="{}" /><slot /></span>',
  },
  IncidentLogList: {
    props: ['modelValue', 'siteId', 'refreshKey'],
    template: '<div data-testid="incident-list" :data-refresh-key="String(refreshKey)" />',
  },
}

const pageResponse = {
  status: 1,
  data: {
    maxPage: 1,
    currentPage: 1,
    list: [],
  },
}

const mountOptions = {
  global: {
    mocks: {
      $t: (key: string) => key,
    },
    stubs,
  },
}

describe('legacy audit page filters', () => {
  beforeEach(() => {
    mocks.loadAccessLog.mockReset().mockResolvedValue(pageResponse)
    mocks.loadSystemLog.mockReset().mockResolvedValue(pageResponse)
    mocks.loadFileChangeLog.mockReset().mockResolvedValue(pageResponse)
    mocks.loadUserSessionLog.mockReset().mockResolvedValue(pageResponse)
    mocks.loadNodeSessionLog.mockReset().mockResolvedValue(pageResponse)
    mocks.loadAuditRegistry.mockReset().mockResolvedValue({
      status: 1,
      data: {
        categories: [{ id: 'operation', labelKey: 'audit.category.operation', label: '操作日志' }],
        modules: [
          { id: 'auth', moduleId: 'auth', labelKey: 'audit.module.userAuth', label: '用户认证', category: 'operation' },
          { id: 'setting', moduleId: 'setting', labelKey: 'audit.module.systemSettings', label: '系统设置', category: 'operation' },
        ],
        actions: [
          { id: 'auth.login', auditModuleId: 'auth', moduleId: 'auth', labelKey: 'audit.action.userLogin', label: '用户登录', severity: 'info' },
          { id: 'setting.update', auditModuleId: 'setting', moduleId: 'setting', labelKey: 'audit.action.updateSettings', label: '更新系统设置', severity: 'warn' },
        ],
        schemas: [],
      },
    })
    mocks.copyText.mockReset()
  })

  it('access log uses the shared date_range filter and sends filter params', async () => {
    const wrapper = mount(AccessLog, mountOptions)
    await flushPromises()

    expect(wrapper.get('[data-testid="filter-props"]').text()).toContain('date_range')
    expect(wrapper.get('[data-testid="filter-types"]').text()).toContain('module:select')
    expect(wrapper.get('[data-testid="filter-options"]').text()).toContain('用户认证=用户认证')
    await wrapper.setData({
      params: {
        date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
        user: 'admin',
        module: '用户认证',
      },
    })
    await wrapper.get('[data-testid="filter-change"]').trigger('click')
    await flushPromises()

    expect(mocks.loadAccessLog).toHaveBeenLastCalledWith(
      1,
      20,
      expect.objectContaining({
        date_range: expect.objectContaining({ start: '2026-06-01T00:00' }),
        user: 'admin',
        module: '用户认证',
      }),
    )
  })

  it('system log sends level and module filters', async () => {
    const wrapper = mount(SystemLog, mountOptions)
    await flushPromises()

    expect(wrapper.get('[data-testid="filter-props"]').text()).toContain('date_range')
    expect(wrapper.get('[data-testid="filter-types"]').text()).toContain('module:select')
    expect(wrapper.get('[data-testid="filter-options"]').text()).toContain('系统设置=系统设置')
    await wrapper.setData({
      params: {
        date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
        level: [2, 3],
        module: '系统设置',
      },
    })
    await wrapper.get('[data-testid="filter-change"]').trigger('click')
    await flushPromises()

    expect(mocks.loadSystemLog).toHaveBeenLastCalledWith(
      1,
      20,
      expect.objectContaining({
        date_range: expect.objectContaining({ end: '2026-06-02T00:00' }),
        level: [2, 3],
        module: '系统设置',
      }),
    )
  })

  it('file change log sends action and user filters', async () => {
    const wrapper = mount(FileChangeLog, mountOptions)
    await flushPromises()

    expect(wrapper.get('[data-testid="filter-props"]').text()).toContain('date_range')
    expect(wrapper.get('[data-testid="filter-types"]').text()).toContain('action:select')
    expect(wrapper.get('[data-testid="filter-options"]').text()).toContain('用户登录=用户登录')
    await wrapper.setData({
      params: {
        date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
        user: 'admin',
        action: '用户登录',
      },
    })
    await wrapper.get('[data-testid="filter-change"]').trigger('click')
    await flushPromises()

    expect(mocks.loadFileChangeLog).toHaveBeenLastCalledWith(
      1,
      20,
      expect.objectContaining({
        date_range: expect.objectContaining({ start: '2026-06-01T00:00' }),
        user: 'admin',
        action: '用户登录',
      }),
    )
  })

  it('user session log resets to page 1 and sends action filters', async () => {
    const wrapper = mount(UserSessionLog, mountOptions)
    await flushPromises()

    expect(wrapper.get('[data-testid="filter-props"]').text()).toContain('date_range')
    ;(wrapper.vm as any).params = {
      page: 3,
      pageSize: 20,
      date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
      user: 'admin',
      action: 0,
    }
    await wrapper.get('[data-testid="filter-change"]').trigger('click')
    await flushPromises()

    expect(mocks.loadUserSessionLog).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1,
      pageSize: 20,
      date_range: expect.objectContaining({ end: '2026-06-02T00:00' }),
      user: 'admin',
      action: 0,
    }))
  })

  it('node session log resets to page 1 and sends node filters', async () => {
    const wrapper = mount(NodeSessionLog, mountOptions)
    await flushPromises()

    expect(wrapper.get('[data-testid="filter-props"]').text()).toContain('date_range')
    ;(wrapper.vm as any).params = {
      page: 2,
      pageSize: 20,
      date_range: { start: '2026-06-01T00:00', end: '2026-06-02T00:00' },
      node: 'node-a',
      action: 1,
    }
    await wrapper.get('[data-testid="filter-change"]').trigger('click')
    await flushPromises()

    expect(mocks.loadNodeSessionLog).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1,
      pageSize: 20,
      date_range: expect.objectContaining({ start: '2026-06-01T00:00' }),
      node: 'node-a',
      action: 1,
    }))
  })
})
