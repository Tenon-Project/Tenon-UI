import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  loadOperationLog: vi.fn(),
  exportAuditCsv: vi.fn(),
  loadAuditRegistry: vi.fn(),
  loadBaseNodeList: vi.fn(),
  copyText: vi.fn(),
  showError: vi.fn(),
}))

vi.mock('@/shared/api/audit/operation_log', () => ({
  default: {
    load_operation_log: (...args: any[]) => mocks.loadOperationLog(...args),
    exportAuditCsv: (...args: any[]) => mocks.exportAuditCsv(...args),
    loadAuditRegistry: (...args: any[]) => mocks.loadAuditRegistry(...args),
  },
}))

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    get_base_node_list: (...args: any[]) => mocks.loadBaseNodeList(...args),
  },
}))

vi.mock('@/scripts/utils/outUtil', () => ({
  default: {
    copyText: (...args: any[]) => mocks.copyText(...args),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: (...args: any[]) => mocks.showError(...args),
  },
}))

import OperationLog from './operationLog.vue'

const stubs = {
  ToolsSelectBar: {
    template: '<div />',
  },
  NotData: {
    template: '<div data-testid="empty" />',
  },
  'v-table': {
    template: '<table><slot /></table>',
  },
  'v-pagination': {
    template: '<nav />',
  },
  'v-icon': {
    template: '<i />',
  },
  'v-btn': {
    props: ['title'],
    template: '<button :title="title" @click="$emit(\'click\')"><slot /></button>',
  },
  'v-dialog': {
    props: ['modelValue'],
    template: '<div v-if="modelValue" data-testid="dialog"><slot /></div>',
  },
  'v-card': {
    template: '<div><slot /></div>',
  },
  'v-card-title': {
    template: '<div><slot /></div>',
  },
  'v-card-text': {
    template: '<div><slot /></div>',
  },
  'v-divider': {
    template: '<hr />',
  },
  'v-select': {
    props: ['label'],
    template: '<div class="select-stub">{{ label }}</div>',
  },
  'v-spacer': {
    template: '<div class="spacer-stub" />',
  },
}

describe('operationLog', () => {
  beforeEach(() => {
    mocks.loadOperationLog.mockReset()
    mocks.exportAuditCsv.mockReset()
    mocks.loadAuditRegistry.mockReset()
    mocks.loadBaseNodeList.mockReset()
    mocks.copyText.mockReset()
    mocks.showError.mockReset()
    mocks.loadAuditRegistry.mockResolvedValue({
      status: 1,
      data: {
        categories: [{ id: 'operation', labelKey: 'audit.category.operation', label: '操作日志' }],
        modules: [
          { id: 'auth', moduleId: 'auth', labelKey: 'audit.module.userAuth', label: '用户认证', category: 'operation' },
          { id: 'permission_manager', moduleId: 'permission_manager', labelKey: 'audit.module.permissionManagement', label: '角色管理', category: 'operation' },
        ],
        actions: [
          { id: 'auth.login', auditModuleId: 'auth', moduleId: 'auth', labelKey: 'audit.action.userLogin', label: '用户登录', severity: 'info', payloadSchemaId: 'auth.login.v1' },
          { id: 'permission_manager.group.delete', auditModuleId: 'permission_manager', moduleId: 'permission_manager', labelKey: 'audit.action.permissionGroupDelete', label: '删除角色', severity: 'critical' },
        ],
        schemas: [{
          schemaId: 'auth.login.v1',
          version: 1,
          fields: [{ name: 'session_id', type: 'str', labelKey: 'audit.payload.auth.sessionId', label: '会话 ID', redact: true }],
          listColumns: [{ key: 'session_id', labelKey: 'audit.payload.auth.sessionId', label: '会话 ID', width: 180 }],
        }],
      },
    })
  })

  it('renders the paged audit response without relying on a double data wrapper', async () => {
    mocks.loadOperationLog.mockResolvedValue({
      status: 1,
      message: '',
      data: {
        maxPage: 2,
        currentPage: '1',
        list: [
          {
            id: 1,
            user: 'admin',
            time: '2026-05-25 23:10:00',
            action: 'create',
            module: 'audit',
            content: 'created record',
            payloadSchemaId: 'auth.login.v1',
            payload: { session_id: 'session-123' },
          },
        ],
      },
    })
    mocks.loadBaseNodeList.mockResolvedValue({
      status: 1,
      data: {
        list: [
          { uuid: 'node-1', name: 'node-a' },
          { uuid: 'node-2', node_name: 'node-b' },
        ],
      },
    })
    mocks.exportAuditCsv.mockResolvedValue({
      data: new Blob(['csv-data'], { type: 'text/csv' }),
    })

    if (typeof window.URL.createObjectURL !== 'function') {
      Object.defineProperty(window.URL, 'createObjectURL', {
        value: vi.fn(),
        writable: true,
      })
    }
    if (typeof window.URL.revokeObjectURL !== 'function') {
      Object.defineProperty(window.URL, 'revokeObjectURL', {
        value: vi.fn(),
        writable: true,
      })
    }
    const createObjectURLSpy = vi.spyOn(window.URL, 'createObjectURL').mockReturnValue('blob:mock-url')
    const revokeObjectURLSpy = vi.spyOn(window.URL, 'revokeObjectURL').mockImplementation(() => {})

    const wrapper = mount(OperationLog, {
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

    const vm = wrapper.vm as any
    expect(vm.maxPage).toBe(2)
    expect(vm.registry.schemas).toEqual([
      expect.objectContaining({ schemaId: 'auth.login.v1' }),
    ])
    expect(vm.currentPage).toBe(1)
    expect(vm.table).toEqual([
      {
        id: 1,
        user: 'admin',
        time: '2026-05-25 23:10:00',
        action: 'create',
        module: 'audit',
        content: 'created record',
        payloadSchemaId: 'auth.login.v1',
        payload: { session_id: 'session-123' },
      },
    ])
    expect(mocks.loadBaseNodeList).toHaveBeenCalledWith('', 1, 1000)
    expect(mocks.loadAuditRegistry).toHaveBeenCalled()
    expect(wrapper.find('[data-testid="operation-log-filter-surface"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="operation-log-node-filter"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="operation-log-export"]').text()).toContain('audit.actions.exportCsv')
    expect(vm.options.find((item: any) => item.prop === 'moduleId').type).toBe('select')
    expect(vm.options.find((item: any) => item.prop === 'actionId').type).toBe('select')
    expect(vm.options.find((item: any) => item.prop === 'category').type).toBe('select')
    expect(vm.moduleOptions).toEqual(expect.arrayContaining([expect.objectContaining({ label: '用户认证', value: 'auth' })]))
    expect(vm.actionOptions).toEqual(expect.arrayContaining([expect.objectContaining({ label: '用户登录', value: 'auth.login' })]))
    expect(vm.categoryOptions).toEqual([expect.objectContaining({ label: '操作日志', value: 'operation' })])
    expect(wrapper.text()).toContain('admin')
    expect(wrapper.text()).toContain('会话 ID')
    expect(wrapper.text()).not.toContain('audit.payload.auth.sessionId')
    expect(wrapper.text()).toContain('session-123')
    expect(mocks.loadOperationLog).toHaveBeenCalled()

    await wrapper.get('[data-testid="operation-log-detail"]').trigger('click')
    await nextTick()
    expect(wrapper.get('[data-testid="dialog"]').text()).toContain('audit.detail.title')
    expect(wrapper.get('[data-testid="dialog"]').text()).toContain('会话 ID')
    expect(wrapper.get('[data-testid="dialog"]').text()).not.toContain('audit.payload.auth.sessionId')
    expect(wrapper.get('[data-testid="dialog"]').text()).toContain('audit.detail.redacted')
    expect(wrapper.get('[data-testid="dialog"]').text()).not.toContain('session-123')

    await wrapper.get('[data-testid="operation-log-copy"]').trigger('click')
    expect(mocks.copyText).toHaveBeenCalledWith(expect.stringContaining('created record'))

    await wrapper.setData({ nodeId: 'node-2' })
    await nextTick()
    expect(mocks.loadOperationLog).toHaveBeenLastCalledWith(
      1,
      20,
      expect.objectContaining({ node_id: 'node-2' }),
    )

    await wrapper.get('[data-testid="operation-log-export"]').trigger('click')
    await flushPromises()
    expect(mocks.exportAuditCsv).toHaveBeenCalledWith(expect.objectContaining({ node_id: 'node-2' }))
    expect(createObjectURLSpy).toHaveBeenCalled()
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-url')

    createObjectURLSpy.mockRestore()
    revokeObjectURLSpy.mockRestore()
  })

  it('passes registered audit filters to the operation log API', async () => {
    mocks.loadOperationLog.mockResolvedValue({
      status: 1,
      data: { maxPage: 1, currentPage: 1, list: [] },
    })
    mocks.loadBaseNodeList.mockResolvedValue({
      status: 1,
      data: { list: [] },
    })

    const wrapper = mount(OperationLog, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await flushPromises()
    await wrapper.setData({
      params: {
        moduleId: 'auth',
        actionId: 'auth.login',
        severity: 'info',
        category: 'operation',
      },
    })
    wrapper.vm.getTable()
    await flushPromises()

    expect(mocks.loadOperationLog).toHaveBeenLastCalledWith(
      1,
      20,
      expect.objectContaining({
        moduleId: 'auth',
        actionId: 'auth.login',
        severity: 'info',
        category: 'operation',
      }),
    )
  })

  it('limits action options to the selected audit module and clears invalid actions', async () => {
    mocks.loadOperationLog.mockResolvedValue({
      status: 1,
      data: { maxPage: 1, currentPage: 1, list: [] },
    })
    mocks.loadBaseNodeList.mockResolvedValue({
      status: 1,
      data: { list: [] },
    })

    const wrapper = mount(OperationLog, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await flushPromises()
    const vm = wrapper.vm as any

    await wrapper.setData({ params: { moduleId: 'auth' } })
    expect(vm.actionOptions).toEqual([
      expect.objectContaining({ value: 'auth.login', label: '用户登录' }),
    ])

    await wrapper.setData({
      params: {
        moduleId: 'permission_manager',
        actionId: 'auth.login',
      },
    })
    vm.handleFilterChange({
      prop: 'moduleId',
      value: 'permission_manager',
      type: 'select',
    })
    await nextTick()

    expect(vm.params.actionId).toBeUndefined()
    expect(vm.actionOptions).toEqual([
      expect.objectContaining({ value: 'permission_manager.group.delete', label: '删除角色' }),
    ])
    expect(mocks.loadOperationLog).toHaveBeenLastCalledWith(
      1,
      20,
      expect.objectContaining({ moduleId: 'permission_manager' }),
    )
  })

  it('loads heatmap drill-down filters from the route', async () => {
    mocks.loadOperationLog.mockResolvedValue({
      status: 1,
      data: { maxPage: 1, currentPage: 1, list: [] },
    })
    mocks.loadBaseNodeList.mockResolvedValue({
      status: 1,
      data: { list: [] },
    })

    const wrapper = mount(OperationLog, {
      global: {
        mocks: {
          $t: (key: string) => key,
          $route: {
            query: {
              audit_start: '2026-05-14T03:30:00+08:00',
              audit_end: '2026-06-13T03:30:00+08:00',
              audit_weekday: '4',
              audit_hour: '2',
            },
          },
          $router: { replace: vi.fn() },
        },
        stubs,
      },
    })

    await nextTick()

    expect(wrapper.vm.params).toEqual({
      date_range: {
        start: '2026-05-14T03:30:00+08:00',
        end: '2026-06-13T03:30:00+08:00',
      },
      weekday: 4,
      hour: 2,
    })
    expect(wrapper.text()).toContain('周五 02:00 - 03:00')
    expect(mocks.loadOperationLog).toHaveBeenCalledWith(
      1,
      20,
      expect.objectContaining({ weekday: 4, hour: 2 }),
    )
  })

  it('keeps the newest audit page when responses arrive out of order', async () => {
    mocks.loadAuditRegistry.mockResolvedValue({ status: 1, data: { categories: [], modules: [], actions: [], schemas: [] } })
    mocks.loadBaseNodeList.mockResolvedValue({ status: 1, data: { list: [] } })
    mocks.loadOperationLog.mockResolvedValue({ status: 1, data: { maxPage: 1, currentPage: 1, list: [] } })

    const wrapper = mount(OperationLog, {
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    let resolveOlder!: (value: unknown) => void
    let resolveNewer!: (value: unknown) => void
    const older = new Promise((resolve) => { resolveOlder = resolve })
    const newer = new Promise((resolve) => { resolveNewer = resolve })
    mocks.loadOperationLog.mockReset()
    mocks.loadOperationLog.mockReturnValueOnce(older).mockReturnValueOnce(newer)

    const vm = wrapper.vm as any
    vm.getTable(1)
    vm.getTable(2)
    resolveNewer({ status: 1, data: { maxPage: 2, currentPage: 2, list: [{ id: 'new', time: '2026-01-01' }] } })
    await flushPromises()
    resolveOlder({ status: 1, data: { maxPage: 2, currentPage: 1, list: [{ id: 'old', time: '2026-01-01' }] } })
    await flushPromises()

    expect(vm.currentPage).toBe(2)
    expect(vm.table).toEqual([expect.objectContaining({ id: 'new' })])
  })
})
