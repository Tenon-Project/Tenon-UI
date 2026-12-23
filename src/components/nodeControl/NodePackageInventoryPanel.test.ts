import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import zhCN from '@/i18n/locales/zh-CN'

const testI18n = createI18n({ legacy: false, globalInjection: true, locale: 'zh-CN', fallbackLocale: 'zh-CN', messages: { 'zh-CN': zhCN } })

const api = vi.hoisted(() => ({
  collectNodePackageInventoryApi: vi.fn(),
  getNodePackageInventoryApi: vi.fn(),
  getNodePackageInventoryHistorySnapshotApi: vi.fn(),
  listNodePackageInventoryHistoryApi: vi.fn(),
}))
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))

import NodePackageInventoryPanel from './NodePackageInventoryPanel.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' },
  VCardText: { template: '<div><slot /></div>' }, VAlert: { template: '<div class="v-alert-stub"><slot /></div>' },
  VIcon: true,
  VList: { template: '<div><slot /></div>' }, VListItem: { template: '<div><slot /><slot name="append" /></div>' },
  VChip: { template: '<span><slot /></span>' }, VTable: { template: '<table><slot /></table>' },
  VTextField: { template: '<input />' }, VPagination: { template: '<nav />' },
  VSelect: { props: ['modelValue', 'items'], template: '<select :value="modelValue"><slot /></select>' },
  VExpansionPanels: { template: '<div><slot /></div>' },
  VExpansionPanel: { template: '<div><slot /></div>' },
  VExpansionPanelTitle: { template: '<div><slot /></div>' },
  VExpansionPanelText: { template: '<div><slot /></div>' },
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
}

describe('NodePackageInventoryPanel', () => {
  beforeEach(() => {
    api.getNodePackageInventoryApi.mockResolvedValue({ data: { data: {
      snapshot_id: 'current', platform: 'linux', package_manager: 'apt-get',
      packages: [{ name: 'bash', version: '5.3', source: 'apt-get' }],
      changes: [{ kind: 'version_changed', package_name: 'bash', source: 'apt-get', before_version: '5.2', after_version: '5.3', maintenance_context: { maintenance_window_id: 'window-1' } }],
    } } })
    api.listNodePackageInventoryHistoryApi.mockResolvedValue({ data: { data: { items: [
      { snapshot_id: 'current', content_sha256: 'a'.repeat(64), collected_at: '2026-07-16T00:00:00Z', is_current: true, package_count: 1, change_count: 1, maintenance_related_changes: 1, truncated: false },
      { snapshot_id: 'old', content_sha256: 'b'.repeat(64), collected_at: '2026-07-15T00:00:00Z', is_current: false, package_count: 1, change_count: 0, maintenance_related_changes: 0, truncated: false },
    ] } } })
    api.getNodePackageInventoryHistorySnapshotApi.mockResolvedValue({ data: { data: {
      snapshot_id: 'old', platform: 'linux', package_manager: 'apt-get', packages: [{ name: 'bash', version: '5.2', source: 'apt-get' }], changes: [],
    } } })
    api.collectNodePackageInventoryApi.mockResolvedValue({ data: { data: { request_id: 'request-1' } } })
  })

  it('loads package history and renders maintenance-associated differences', async () => {
    const wrapper = mount(NodePackageInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    await flushPromises()
    expect(api.getNodePackageInventoryApi).toHaveBeenCalledWith('node-1')
    expect(api.listNodePackageInventoryHistoryApi).toHaveBeenCalledWith('node-1')
    expect(wrapper.text()).toContain('维护关联')
    expect(wrapper.text()).toContain('历史快照：2')
  })

  it('uses the shared API to load a historic package snapshot', async () => {
    const wrapper = mount(NodePackageInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    await flushPromises()
    await (wrapper.vm as unknown as { viewHistory: (snapshotId: string) => Promise<void> }).viewHistory('old')
    expect(api.getNodePackageInventoryHistorySnapshotApi).toHaveBeenCalledWith('node-1', 'old')
    expect(wrapper.text()).toContain('5.2')
  })

  it('submits package collection with a request idempotency key through the shared API', async () => {
    const wrapper = mount(NodePackageInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    await flushPromises()
    await wrapper.find('[data-testid="package-inventory-collect"]').trigger('click')
    await flushPromises()
    expect(api.collectNodePackageInventoryApi).toHaveBeenCalledWith('node-1', expect.any(String))
  })

  it('formats collected_at timestamps and renders calm empty state without v-alert when no snapshot exists', async () => {
    api.getNodePackageInventoryApi.mockResolvedValueOnce({ data: { data: {
      snapshot_id: 'current', platform: 'linux', package_manager: 'apt-get', collected_at: '2026-07-16T00:00:00Z',
      packages: [{ name: 'bash', version: '5.3', source: 'apt-get' }], changes: [],
    } } })
    const wrapper = mount(NodePackageInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('2026-07-16T00:00:00Z')
    wrapper.unmount()

    api.getNodePackageInventoryApi.mockResolvedValueOnce({ data: { data: { status: 'none' } } })
    const emptyWrapper = mount(NodePackageInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    await flushPromises()
    expect(emptyWrapper.find('[data-testid="package-inventory-empty-state"]').exists()).toBe(true)
    expect(emptyWrapper.find('.v-alert-stub').exists()).toBe(false)
  })
})
