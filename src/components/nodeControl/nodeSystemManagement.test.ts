import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi, beforeEach } from 'vitest'

const api = vi.hoisted(() => ({
  confirmNodeSystemManagementRollbackApi: vi.fn(),
  createNodeSystemManagementOperationApi: vi.fn(),
  getNodeSystemManagementCapabilitiesApi: vi.fn(),
  listNodeSystemManagementOperationsApi: vi.fn(),
  refreshNodeSystemManagementCapabilitiesApi: vi.fn(),
}))

vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
vi.mock('@/modules/nodes/node-control/composables/usePanelRefresh', () => ({
  usePanelRefresh: vi.fn(() => ({ markRefreshed: vi.fn() })),
}))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => {
    if (!params) return key
    return Object.entries(params).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), key)
  } }),
}))

import NodeSystemManagement from './nodeSystemManagement.vue'

const stubs = {
  VIcon: true,
  VBtn: {
    props: ['disabled', 'title', 'icon', 'loading'],
    template: '<button :data-testid="$attrs[\'data-testid\']" :disabled="disabled" :title="title" @click="$emit(\'click\', $event)"><slot /></button>',
  },
  VAlert: { template: '<div class="v-alert-stub"><slot /></div>' },
  VChip: { template: '<span><slot /></span>' },
  VCard: { template: '<section :data-testid="$attrs[\'data-testid\']"><slot /></section>' },
  VCardTitle: { template: '<h3><slot /></h3>' },
  VCardText: { template: '<div><slot /></div>' },
  VCardActions: { template: '<div><slot /></div>' },
  VSelect: true,
  VTextField: true,
  VBtnToggle: { template: '<div><slot /></div>' },
  VList: { template: '<div><slot /></div>' },
  VListItem: {
    template: '<div class="v-list-item-stub"><slot name="title" /><slot name="subtitle" /><slot /></div>',
  },
  VDataTable: {
    props: ['items', 'headers'],
    template: `<div class="v-data-table-stub" :data-testid="$attrs['data-testid']">
      <div v-for="(item, idx) in items" :key="idx" class="v-data-table-row">
        <slot name="item.name" :item="item">{{ item.name }}</slot>
        <slot name="item.status" :item="item">{{ item.status }}</slot>
        <slot name="item.startup" :item="item">{{ item.startup }}</slot>
        <slot name="item.actions" :item="item" />
      </div>
    </div>`,
  },
  VDialog: { template: '<div />' },
  VNavigationDrawer: {
    props: ['modelValue'],
    template: '<aside v-if="modelValue" :data-testid="$attrs[\'data-testid\']"><slot /></aside>',
  },
  VSpacer: true,
}

describe('nodeSystemManagement', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders ONLY a clean unavailable state when offline without toolbar, alerts, or capability probing', async () => {
    api.listNodeSystemManagementOperationsApi.mockResolvedValueOnce({ data: [] })
    const wrapper = mount(NodeSystemManagement, {
      props: { nodeUuid: 'node-1', online: false, domain: 'service' },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="system-management-unavailable"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="operations-history-btn"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="refresh-capabilities-btn"]').exists()).toBe(false)
    expect(wrapper.find('.v-alert-stub').exists()).toBe(false)
    expect(wrapper.text()).toContain('node.control.systemManagement.unavailable.offlineTitle')
    expect(api.getNodeSystemManagementCapabilitiesApi).not.toHaveBeenCalled()
    expect(api.listNodeSystemManagementOperationsApi).toHaveBeenCalledWith('node-1')
  })

  it('auto-probes capabilities once when capability_not_reported and never prints raw error codes', async () => {
    api.getNodeSystemManagementCapabilitiesApi
      .mockResolvedValueOnce({ data: { reasons: ['capability_not_reported'] } })
      .mockResolvedValueOnce({ data: { reasons: ['capability_not_reported'] } })
    api.refreshNodeSystemManagementCapabilitiesApi.mockResolvedValueOnce({ data: {} })
    api.listNodeSystemManagementOperationsApi.mockResolvedValueOnce({ data: [] })

    const wrapper = mount(NodeSystemManagement, {
      props: { nodeUuid: 'node-1', online: true, domain: 'firewall' },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    expect(api.refreshNodeSystemManagementCapabilitiesApi).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="system-management-unavailable"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="operations-history-btn"]').exists()).toBe(false)
    expect(wrapper.find('.v-alert-stub').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('capability_not_reported')
    expect(wrapper.text()).toContain('node.control.systemManagement.unavailable.firewallTitle')
    expect(wrapper.find('[data-testid="redetect-capabilities-btn"]').exists()).toBe(true)
  })

  it('renders ONLY Services workspace when domain="service" with reload/enable/disable and service-scoped history', async () => {
    api.getNodeSystemManagementCapabilitiesApi.mockResolvedValueOnce({
      data: {
        service_backend: 'systemd',
        service_operations: ['list', 'detail', 'logs', 'start', 'stop', 'restart', 'reload', 'enable', 'disable'],
        firewall_backend: 'nftables',
        firewall_capabilities: ['status', 'list', 'preview', 'create', 'delete'],
      },
    })
    api.listNodeSystemManagementOperationsApi.mockResolvedValueOnce({
      data: [
        {
          operation_id: 'op-svc-list',
          domain: 'service',
          operation: 'list',
          status: 'succeeded',
          submitted_at: '2026-12-20T12:00:00Z',
          result: {
            changes: {
              services: [
                { id: 'node-client.service', name: 'node-client', status: 'active', startup: 'enabled', backend: 'systemd' },
                { id: 'ssh.service', name: 'ssh', status: 'active', startup: 'enabled', backend: 'systemd' },
              ],
            },
          },
        },
        {
          operation_id: 'op-fw-list',
          domain: 'firewall',
          operation: 'list',
          status: 'succeeded',
          submitted_at: '2026-12-20T12:01:00Z',
          result: {
            changes: {
              rules: [
                { id: 'r1', name: 'allow-ssh', direction: 'in', action: 'allow', protocol: 'tcp', destination_ports: ['22'] },
              ],
            },
          },
        },
      ],
    })

    const wrapper = mount(NodeSystemManagement, {
      props: { nodeUuid: 'node-1', online: true, domain: 'service' },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="services-workspace"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="firewall-workspace"]').exists()).toBe(false)

    const tableText = wrapper.find('[data-testid="services-data-table"]').text()
    expect(tableText).toContain('node-client')
    expect(tableText).toContain('ssh')

    expect(wrapper.find('button[title="node.control.systemManagement.serviceActions.reload"]').exists()).toBe(true)
    expect(wrapper.find('button[title="node.control.systemManagement.serviceActions.enable"]').exists()).toBe(true)
    expect(wrapper.find('button[title="node.control.systemManagement.serviceActions.disable"]').exists()).toBe(true)

    await wrapper.find('[data-testid="operations-history-btn"]').trigger('click')
    await flushPromises()
    const historyDrawer = wrapper.find('[data-testid="operations-history-drawer"]')
    expect(historyDrawer.exists()).toBe(true)
    expect(historyDrawer.text()).toContain('service · list')
    expect(historyDrawer.text()).not.toContain('firewall · list')
  })

  it('renders ONLY Firewall workspace when domain="firewall" with firewall-scoped history', async () => {
    api.getNodeSystemManagementCapabilitiesApi.mockResolvedValueOnce({
      data: {
        service_backend: 'systemd',
        service_operations: ['list'],
        firewall_backend: 'nftables',
        firewall_capabilities: ['status', 'list', 'preview', 'create', 'delete'],
      },
    })
    api.listNodeSystemManagementOperationsApi.mockResolvedValueOnce({
      data: [
        {
          operation_id: 'op-svc-list',
          domain: 'service',
          operation: 'list',
          status: 'succeeded',
          result: { changes: { services: [{ id: 'ssh.service', name: 'ssh', status: 'active' }] } },
        },
        {
          operation_id: 'op-fw-list',
          domain: 'firewall',
          operation: 'list',
          status: 'succeeded',
          result: {
            changes: {
              rules: [
                { id: 'r1', name: 'allow-ssh', direction: 'in', action: 'allow', protocol: 'tcp', destination_ports: ['22'] },
              ],
            },
          },
        },
      ],
    })

    const wrapper = mount(NodeSystemManagement, {
      props: { nodeUuid: 'node-1', online: true, domain: 'firewall' },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="firewall-workspace"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="services-workspace"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="firewall-data-table"]').text()).toContain('allow-ssh')

    await wrapper.find('[data-testid="operations-history-btn"]').trigger('click')
    await flushPromises()
    const historyDrawer = wrapper.find('[data-testid="operations-history-drawer"]')
    expect(historyDrawer.text()).toContain('firewall · list')
    expect(historyDrawer.text()).not.toContain('service · list')
  })
})
