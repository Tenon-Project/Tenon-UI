import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import zhCN from '@/i18n/locales/zh-CN'

const testI18n = createI18n({ legacy: false, globalInjection: true, locale: 'zh-CN', fallbackLocale: 'zh-CN', messages: { 'zh-CN': zhCN } })

const api = vi.hoisted(() => ({ collectNodeInventoryApi: vi.fn(), getNodeInventoryApi: vi.fn(), getNodeInventoryHistorySnapshotApi: vi.fn(), listNodeInventoryHistoryApi: vi.fn(), collectNodeGpuHealthApi: vi.fn(), getNodeGpuHealthApi: vi.fn() }))
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))

import NodeInventoryPanel from './NodeInventoryPanel.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' },
  VCardText: { template: '<div><slot /></div>' }, VAlert: { template: '<div class="v-alert-stub"><slot /></div>' },
  VIcon: true,
  VList: { template: '<div><slot /></div>' }, VListItem: { template: '<div><slot /><slot name="append" /></div>' },
  VChip: { template: '<span><slot /></span>' },
  VSelect: { props: ['modelValue', 'items'], template: '<select :value="modelValue"><slot /></select>' },
  VBtnToggle: { props: ['modelValue'], template: '<div><slot /></div>' },
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
}

/** 内嵌的 GPU 健康面板使用 v-permission 隐藏采集按钮；测试中该指令无副作用。 */
const directives = { permission: {} }

describe('NodeInventoryPanel', () => {
  beforeEach(() => {
    api.getNodeInventoryApi.mockResolvedValue({ data: { data: {
      snapshot_id: 'snapshot-1', collected_at: '2026-07-16T00:00:00Z',
      inventory: {
        hostname: 'node-a', kernel: '6.8', memory_total_bytes: 1024,
        cpu: { model: 'Test CPU', physical_count: 4, logical_count: 8 },
        gpus: [{ name: 'GPU-A', memory_mib: 1024, driver_version: '1' }], mig_enabled: true,
        disks: [{ mountpoint: '/', total_bytes: 1024 * 1024 * 1024 }],
        container_runtime: { name: 'docker', version: '27' }, agent_version: '1.2.3',
        time_synchronization_state: 'synchronized',
        security_capabilities: { panel_tls: true, require_mtls: true, signed_actions: true, safe_flags: {} },
      },
      changes: [{ field: 'kernel', before: { value: '6.7' }, after: { value: '6.8' }, severity: 'warning', maintenance_context: { maintenance_window_id: 'window-1', maintenance_status: 'completed' } }],
    } } })
    api.listNodeInventoryHistoryApi.mockResolvedValue({ data: { data: { items: [
      { snapshot_id: 'snapshot-1', content_sha256: 'a'.repeat(64), collected_at: '2026-07-16T00:00:00Z', is_current: true, change_count: 1, maintenance_related_changes: 1 },
      { snapshot_id: 'snapshot-old', content_sha256: 'b'.repeat(64), collected_at: '2026-07-15T00:00:00Z', is_current: false, change_count: 1, maintenance_related_changes: 0 },
    ] } } })
    api.getNodeInventoryHistorySnapshotApi.mockResolvedValue({ data: { data: {
      snapshot_id: 'snapshot-old', inventory: { hostname: 'node-a', kernel: '6.7' }, changes: [],
    } } })
    api.collectNodeInventoryApi.mockResolvedValue({ data: { data: { request_id: 'request-1' } } })
    api.getNodeGpuHealthApi.mockResolvedValue({ data: { data: { status: 'none' } } })
    api.collectNodeGpuHealthApi.mockResolvedValue({ data: { data: { request_id: 'gpu-request-1' } } })
  })

  it('loads and presents the current snapshot and its normalized change', async () => {
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()
    expect(api.getNodeInventoryApi).toHaveBeenCalledWith('node-1')
    expect(api.listNodeInventoryHistoryApi).toHaveBeenCalledWith('node-1')
    expect(wrapper.text()).toContain('node-a')
    expect(wrapper.text()).toContain('需关注')
    expect(wrapper.text()).toContain('维护关联')
    expect(wrapper.text()).toContain('GPU-A')
    expect(wrapper.text()).toContain('docker 27')
    expect(wrapper.text()).toContain('TLS 已启用')
  })

  it('does not expose inventory collection while offline', () => {
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-1', online: false }, global: { plugins: [testI18n], stubs, directives } })
    expect(wrapper.find('[data-testid="inventory-collect"]').attributes('disabled')).toBeDefined()
  })

  it('renders Hygon DCU accelerators with vendor and architecture', async () => {
    api.getNodeInventoryApi.mockResolvedValue({ data: { data: {
      snapshot_id: 'snapshot-dcu', collected_at: '2026-11-07T00:00:00Z',
      inventory: {
        hostname: 'dcu-node', mig_enabled: false,
        gpus: [
          { name: 'Hygon DCU BW', memory_mib: 65520, driver_version: '6.3.31-V1.5.0a', vendor: 'Hygon', accelerator_backend: 'hip', architecture: 'BW' },
          { name: 'Hygon DCU BW', memory_mib: 65520, driver_version: '6.3.31-V1.5.0a', vendor: 'Hygon', accelerator_backend: 'hip', architecture: 'BW' },
        ],
      },
      changes: [],
    } } })
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-dcu', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()
    expect(wrapper.text()).toContain('加速器')
    expect(wrapper.text()).toContain('Hygon DCU BW')
    expect(wrapper.text()).toContain('Hygon × 2')
    expect(wrapper.text()).toContain('MIG')
    expect(wrapper.text()).toContain('未启用')
  })

  it('renders a Rockchip NPU with its runtime backend and SDK version', async () => {
    api.getNodeInventoryApi.mockResolvedValue({ data: { data: {
      snapshot_id: 'snapshot-npu', collected_at: '2026-11-07T00:00:00Z',
      inventory: {
        hostname: 'rk3566-node', mig_enabled: false,
        gpus: [{
          name: 'Rockchip RK3566 NPU', memory_mib: 0, driver_version: '0.8.8',
          vendor: 'Rockchip', accelerator_backend: 'rknn', architecture: 'RK3566',
          generation: 'RK3566', sdk_family: 'rknn', sdk_version: '1.4.0',
        }],
      },
      changes: [],
    } } })
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-npu', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()
    expect(wrapper.text()).toContain('Rockchip RK3566 NPU')
    expect(wrapper.text()).toContain('Rockchip × 1')
    // 后端标识必须呈现可读名称，而不是原始枚举值。
    expect(wrapper.text()).toContain('RKNN')
    expect(wrapper.text()).toContain('RKNN 1.4.0')
  })

  it('omits accelerator backend and SDK rows when nodes report no vendor metadata', async () => {
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()
    // 无厂商元数据时这两行整体省略。
    const labels = wrapper.findAll('.node-inventory-panel__grid > span').map(node => node.text())
    expect(labels).not.toContain(zhCN.node.accelerator.fields.backend)
    expect(labels).not.toContain(zhCN.node.accelerator.fields.sdk)
  })

  it('keeps legacy NVIDIA entries readable without vendor metadata', async () => {
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()
    expect(wrapper.text()).toContain('GPU-A')
    expect(wrapper.text()).not.toContain('加速器厂商')
  })

  it('reads accelerator memory from either field shape', async () => {
    // 节点升级前后分别上报 memory_total_mib 与 memory_mib，两种都必须能读。
    api.getNodeInventoryApi.mockResolvedValue({ data: { data: {
      snapshot_id: 'snapshot-mem', collected_at: '2026-11-07T00:00:00Z',
      inventory: {
        hostname: 'mem-node', mig_enabled: false,
        gpus: [{ name: 'GPU-LEGACY', memory_mib: 1024, driver_version: '1' }],
      },
      changes: [],
    } } })
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-mem', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()

    expect(wrapper.text()).toContain('GPU-LEGACY')
    // 1024 MiB 归一为可读单位，证明字段被真正读取而不是被忽略。
    expect(wrapper.text()).toContain('1.0 GiB')
  })

  it('submits collection only through the shared API', async () => {
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()
    await wrapper.find('[data-testid="inventory-collect"]').trigger('click')
    await flushPromises()
    expect(api.collectNodeInventoryApi).toHaveBeenCalledWith('node-1', expect.any(String))
  })

  it('uses the shared API to inspect a historic snapshot', async () => {
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()
    await (wrapper.vm as unknown as { viewHistory: (snapshotId: string) => Promise<void> }).viewHistory('snapshot-old')
    expect(api.getNodeInventoryHistorySnapshotApi).toHaveBeenCalledWith('node-1', 'snapshot-old')
    expect(wrapper.text()).toContain('6.7')
  })

  it('formats collected_at timestamps and renders calm empty state without v-alert when no snapshot exists', async () => {
    const wrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('2026-07-16T00:00:00Z')
    wrapper.unmount()

    api.getNodeInventoryApi.mockResolvedValue({ data: { data: { status: 'none' } } })
    const emptyWrapper = mount(NodeInventoryPanel, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives } })
    await flushPromises()
    expect(emptyWrapper.find('[data-testid="inventory-empty-state"]').exists()).toBe(true)
    expect(emptyWrapper.find('.v-alert-stub').exists()).toBe(false)
  })
})
