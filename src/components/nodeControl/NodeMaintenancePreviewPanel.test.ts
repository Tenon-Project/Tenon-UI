import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import zhCN from '@/i18n/locales/zh-CN'

const i18n = createI18n({ legacy: false, globalInjection: true, locale: 'zh-CN', messages: { 'zh-CN': zhCN } })

const api = vi.hoisted(() => ({
  cancelNodeMaintenancePreviewApi: vi.fn(),
  createDockerMaintenancePreviewApi: vi.fn(), createPackageCacheMaintenancePreviewApi: vi.fn(),
  executeDockerMaintenancePreviewApi: vi.fn(), executePackageCacheMaintenancePreviewApi: vi.fn(),
  getDockerMaintenancePreviewApi: vi.fn(), getPackageCacheMaintenancePreviewApi: vi.fn(),
}))
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))

import NodeMaintenancePreviewPanel from './NodeMaintenancePreviewPanel.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' }, VCardText: { template: '<div><slot /></div>' },
  VAlert: { template: '<div><slot /></div>' }, VList: { template: '<div><slot /></div>' },
  VListItem: { props: ['title', 'subtitle'], template: '<div>{{ title }} {{ subtitle }}<slot /><slot name="prepend" /></div>' }, VListItemTitle: { template: '<strong><slot /></strong>' }, VListItemSubtitle: { template: '<small><slot /></small>' },
  VCheckbox: { props: ['label', 'modelValue', 'value'], template: '<label>{{ label }}<input type="checkbox" :value="value" @change="$emit(\'update:modelValue\', $event.target.checked ? value : false)" /></label>' },
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  VChip: { template: '<span><slot /></span>' },
  VProgressLinear: { template: '<div />' },
  VDivider: { template: '<hr />' },
  VIcon: true,
}

describe('NodeMaintenancePreviewPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.createDockerMaintenancePreviewApi.mockResolvedValue({ data: { data: { preview_id: 'preview-1' } } })
    api.getDockerMaintenancePreviewApi.mockResolvedValue({ data: { data: {
      preview_id: 'preview-1', node_uuid: 'node-1', kind: 'docker', status: 'ready', snapshot: { estimated_reclaimable_bytes: 5 },
      snapshot_sha256: 'a'.repeat(64), expires_at: '2026-07-16T01:00:00Z', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null,
      items: [{ resource_type: 'image', resource_id: 'sha256:old', size_bytes: 5, reclaimable_bytes: 5, selectable: true, protected: false }],
    } } })
  })

  it('does not expose disabled scans or dispatch them', async () => {
    const wrapper = mount(NodeMaintenancePreviewPanel, { props: { nodeUuid: 'node-1', online: true, dockerEnabled: false, packageCacheEnabled: false }, global: { stubs, plugins: [i18n] } })
    expect(wrapper.find('[data-testid="docker-preview-start"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="package-cache-preview-start"]').exists()).toBe(false)
    const vm = wrapper.vm as unknown as { start: (kind: 'docker' | 'package-cache') => Promise<void> }
    await vm.start('docker')
    await vm.start('package-cache')
    expect(api.createDockerMaintenancePreviewApi).not.toHaveBeenCalled()
    expect(api.createPackageCacheMaintenancePreviewApi).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('starts and refreshes a Docker preview only through shared APIs', async () => {
    const wrapper = mount(NodeMaintenancePreviewPanel, { props: { nodeUuid: 'node-1', online: true, dockerEnabled: true, packageCacheEnabled: true }, global: { stubs, plugins: [i18n] } })
    await wrapper.find('[data-testid="docker-preview-start"]').trigger('click')
    await flushPromises()
    expect(api.createDockerMaintenancePreviewApi).toHaveBeenCalledWith('node-1', expect.any(String))
    await wrapper.get('button:nth-of-type(3)').trigger('click')
    await flushPromises()
    expect(api.getDockerMaintenancePreviewApi).toHaveBeenCalledWith('node-1', 'preview-1')
    expect(wrapper.text()).toContain('sha256:old')
  })

  it('loads the deep-linked frozen preview for the current node without creating a new scan', async () => {
    mount(NodeMaintenancePreviewPanel, { props: { nodeUuid: 'node-1', online: true, dockerEnabled: true, packageCacheEnabled: true, initialPreviewId: 'preview-1' }, global: { stubs, plugins: [i18n] } })
    await flushPromises()
    expect(api.getDockerMaintenancePreviewApi).toHaveBeenCalledWith('node-1', 'preview-1')
    expect(api.createDockerMaintenancePreviewApi).not.toHaveBeenCalled()
  })

  it('keeps a disabled feature preview readable without selection or execution controls', async () => {
    const wrapper = mount(NodeMaintenancePreviewPanel, { props: { nodeUuid: 'node-1', online: true, dockerEnabled: false, packageCacheEnabled: false, initialPreviewId: 'preview-1' }, global: { stubs, plugins: [i18n] } })
    await flushPromises()
    expect(wrapper.text()).toContain('sha256:old')
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="maintenance-preview-execute"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="maintenance-preview-cancel"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows actual reclaimed space and per-resource execution evidence after a frozen run', async () => {
    api.getDockerMaintenancePreviewApi.mockResolvedValue({ data: { data: {
      preview_id: 'preview-1', node_uuid: 'node-1', kind: 'docker', status: 'executed', snapshot: { estimated_reclaimable_bytes: 12 },
      snapshot_sha256: 'a'.repeat(64), expires_at: '2026-07-16T01:00:00Z', error_message: '', approval_request_id: '', selected_resource_ids: ['sha256:old'],
      execution_result: { actual_freed_bytes: 8, before_reclaimable_bytes: 12, after_reclaimable_bytes: 4, items: [{ resource_type: 'image', resource_id: 'sha256:old', status: 'skipped', reason: 'resource_in_use_or_changed' }] },
      executed_at: '2026-07-16T00:01:00Z', items: [{ resource_type: 'image', resource_id: 'sha256:old', size_bytes: 12, reclaimable_bytes: 12, selectable: true, protected: false }],
    } } })
    const wrapper = mount(NodeMaintenancePreviewPanel, { props: { nodeUuid: 'node-1', online: true, dockerEnabled: true, packageCacheEnabled: true }, global: { stubs, plugins: [i18n] } })
    await wrapper.find('[data-testid="docker-preview-start"]').trigger('click')
    await flushPromises()
    await wrapper.get('button:nth-of-type(3)').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('实际释放：8 B')
    expect(wrapper.text()).toContain('resource_in_use_or_changed')
  })

  it('requires an explicit volume-deletion acknowledgement before selecting a default-protected volume', async () => {
    api.getDockerMaintenancePreviewApi.mockResolvedValue({ data: { data: {
      preview_id: 'preview-1', node_uuid: 'node-1', kind: 'docker', status: 'ready', snapshot: { estimated_reclaimable_bytes: 24 },
      snapshot_sha256: 'a'.repeat(64), expires_at: '2026-07-16T01:00:00Z', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null,
      items: [{ resource_type: 'volume', resource_id: 'approved-volume', size_bytes: 24, reclaimable_bytes: 24, selectable: false, protected: true, protection_reason: 'volume_default' }],
    } } })
    const wrapper = mount(NodeMaintenancePreviewPanel, { props: { nodeUuid: 'node-1', online: true, dockerEnabled: true, packageCacheEnabled: true }, global: { stubs, plugins: [i18n], directives: { permission: () => undefined } } })
    await wrapper.find('[data-testid="docker-preview-start"]').trigger('click')
    await flushPromises()
    await wrapper.get('button:nth-of-type(3)').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('允许删除未使用数据卷（需要两人审批）')
    const vm = wrapper.vm as unknown as { allowVolumeDeletion: boolean; selectedResourceIds: string[]; submitExecution: () => Promise<void> }
    vm.allowVolumeDeletion = true
    vm.selectedResourceIds = ['approved-volume']
    api.executeDockerMaintenancePreviewApi.mockResolvedValue({ data: { data: { status: 'waiting_approval' } } })
    await vm.submitExecution()
    expect(api.executeDockerMaintenancePreviewApi).toHaveBeenCalledWith('node-1', 'preview-1', {
      snapshot_sha256: 'a'.repeat(64), resource_ids: ['approved-volume'], allow_volume_deletion: true, idempotency_key: expect.any(String),
    })
  })
})
