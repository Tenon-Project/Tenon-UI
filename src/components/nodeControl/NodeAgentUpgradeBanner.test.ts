import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import zhCN from '@/i18n/locales/zh-CN'

const apiMocks = vi.hoisted(() => ({
  listAgentReleasesApi: vi.fn(),
  listNodeAgentUpgradeOperationsApi: vi.fn(),
  smartUpgradeNodeAgentApi: vi.fn(),
}))

const streamMocks = vi.hoisted(() => ({ handler: undefined as undefined | ((event: any) => void), connect: vi.fn(), close: vi.fn() }))
vi.mock('@/shared/realtime/nodeSystemMaintenanceStream', () => ({
  NodeSystemMaintenanceStreamClient: class {
    onEvent(handler: (event: any) => void) { streamMocks.handler = handler }
    connect() { streamMocks.connect(); return Promise.resolve() }
    close() { streamMocks.close() }
  },
}))

const twoFactorMocks = vi.hoisted(() => ({
  collectOperationTwoFactorCode: vi.fn(),
}))

vi.mock('@/shared/api/node_manager', () => apiMocks)
vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: () => twoFactorMocks.collectOperationTwoFactorCode(),
}))
vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: vi.fn(), showWarning: vi.fn(), showError: vi.fn() },
}))
vi.mock('@/scripts/utils/apiError', () => ({ showRequestError: vi.fn() }))

import NodeAgentUpgradeBanner from './NodeAgentUpgradeBanner.vue'

const testI18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: 'zh-CN',
  fallbackLocale: 'zh-CN',
  messages: { 'zh-CN': zhCN },
})

const stubs = {
  VAvatar: { template: '<div><slot /></div>' },
  VIcon: true,
  VChip: { template: '<span :data-testid="$attrs[\'data-testid\']"><slot /></span>' },
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :data-testid="$attrs[\'data-testid\']" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  VProgressLinear: { template: '<div />' },
  VTable: { template: '<table><slot /></table>' },
}

describe('NodeAgentUpgradeBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    streamMocks.handler = undefined
    apiMocks.listAgentReleasesApi.mockResolvedValue({ data: { latest_version: '2.1.0', releases: [] } })
    apiMocks.listNodeAgentUpgradeOperationsApi.mockResolvedValue({ data: { items: [] } })
    apiMocks.smartUpgradeNodeAgentApi.mockResolvedValue({ data: { channel: 'grpc' } })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('123456')
  })

  it('never renders vunknown and treats unknown version as update available when a release exists', async () => {
    const wrapper = mount(NodeAgentUpgradeBanner, {
      props: {
        nodeUuid: 'node-1',
        online: true,
        agentVersion: 'unknown',
        nodeUpgradeEnabled: true,
        osType: 'Linux',
      },
      global: { plugins: [testI18n], stubs },
    })
    await flushPromises()

    expect(wrapper.text()).not.toContain('vunknown')
    expect(wrapper.find('[data-testid="agent-current-version"]').text()).toBe('未知')
    expect(wrapper.find('[data-testid="agent-latest-version"]').text()).toBe('v2.1.0')
    expect(wrapper.find('[data-testid="agent-upgrade-status-chip"]').text()).toContain('有可用更新')
    expect(wrapper.find('[data-testid="agent-one-click-upgrade"]').exists()).toBe(true)
    // Manual URL / SHA256 accordion must be completely removed
    expect(wrapper.text()).not.toContain('手动指定升级包')
    expect(wrapper.text()).not.toContain('源码包 URL')
    expect(wrapper.text()).not.toContain('将优先通过在线 gRPC')
    wrapper.unmount()
  })

  it('shows up-to-date status and hides upgrade CTA when already on latest version', async () => {
    const wrapper = mount(NodeAgentUpgradeBanner, {
      props: {
        nodeUuid: 'node-1',
        online: true,
        agentVersion: '2.1.0',
        nodeUpgradeEnabled: true,
        osType: 'Linux',
      },
      global: { plugins: [testI18n], stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="agent-current-version"]').text()).toBe('v2.1.0')
    expect(wrapper.find('[data-testid="agent-upgrade-status-chip"]').text()).toContain('已是最新版本')
    expect(wrapper.find('[data-testid="agent-one-click-upgrade"]').exists()).toBe(false)
    await wrapper.find('[data-testid="agent-check-update"]').trigger('click')
    await flushPromises()
    expect(apiMocks.listAgentReleasesApi).toHaveBeenCalledTimes(2)
  })

  it('triggers smart upgrade and renders concise upgrade history without manual inputs', async () => {
    apiMocks.listNodeAgentUpgradeOperationsApi.mockResolvedValue({
      data: {
        items: [{
          operation_id: 'upg-1',
          request_id: 'req-1',
          target_version: '2.1.0',
          status: 'succeeded',
          error_code: '',
          error_message: '',
          result: {},
          created_at: '2026-12-20T10:00:00Z',
        }],
      },
    })
    const wrapper = mount(NodeAgentUpgradeBanner, {
      props: {
        nodeUuid: 'node-1',
        online: true,
        agentVersion: '2.0.0',
        nodeUpgradeEnabled: true,
        osType: 'Linux',
      },
      global: { plugins: [testI18n], stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="agent-upgrade-history"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="agent-upgrade-history"]').text()).toContain('v2.1.0')

    await wrapper.find('[data-testid="agent-one-click-upgrade"]').trigger('click')
    await flushPromises()

    expect(apiMocks.smartUpgradeNodeAgentApi).toHaveBeenCalledWith('node-1', expect.objectContaining({
      channel: 'auto',
      target_version: '2.1.0',
      code: '123456',
    }))
  })
  it('renders translated lifecycle/logs from real SSE snapshots and requests authoritative version refresh on completion', async () => {
    const operation = {
      operation_id: 'op-live', node_uuid: 'node-1', request_id: 'req-1',
      target_version: '2.1.0', status: 'running', error_code: '', error_message: '',
      created_at: '2026-12-20T10:00:00Z', sent_at: '2026-12-20T10:00:01Z',
      started_at: '2026-12-20T10:00:02Z', result: { percent: 0, logs: [] },
    }
    apiMocks.listNodeAgentUpgradeOperationsApi.mockResolvedValue({ data: { items: [operation] } })
    const wrapper = mount(NodeAgentUpgradeBanner, {
      props: { nodeUuid: 'node-1', online: true, agentVersion: '2.0.0', nodeUpgradeEnabled: true, osType: 'Linux' },
      global: { plugins: [testI18n], stubs },
    })
    await flushPromises()
    expect(streamMocks.connect).toHaveBeenCalledOnce()
    expect(wrapper.find('[data-testid="agent-upgrade-live-progress"]').text()).toContain('升级中')
    streamMocks.handler?.({ operation_id: operation.operation_id, event: 'agent_upgrade', operation: {
      ...operation, result: { percent: 70, logs: [{ time: '2026-12-20T10:00:03Z', phase: 'progress', message: '更新依赖', percent: 70 }] },
    } })
    await flushPromises()
    expect(wrapper.find('[data-testid="agent-upgrade-log"]').text()).toContain('更新依赖')
    streamMocks.handler?.({ operation_id: operation.operation_id, event: 'agent_upgrade', operation: {
      ...operation, status: 'succeeded', completed_at: '2026-12-20T10:00:04Z',
      result: { percent: 100, logs: [{ time: '2026-12-20T10:00:03Z', phase: 'progress', message: '更新依赖', percent: 70 }] },
    } })
    await flushPromises()
    expect(wrapper.find('[data-testid="agent-upgrade-live-progress"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="agent-upgrade-history"]').text()).toContain('升级成功')
    expect(wrapper.find('[data-testid="agent-upgrade-history"]').text()).not.toContain('succeeded')
    expect(wrapper.find('[data-testid="agent-upgrade-history"]').text()).not.toContain('--')
    expect(wrapper.emitted('upgrade-completed')).toHaveLength(1)
    expect(wrapper.find('[data-testid="agent-current-version"]').text()).toBe('v2.0.0')
    await wrapper.setProps({ agentVersion: '2.1.0', upgradeAvailable: true })
    expect(wrapper.find('[data-testid="agent-current-version"]').text()).toBe('v2.1.0')
    expect(wrapper.find('[data-testid="agent-upgrade-status-chip"]').text()).toContain('已是最新版本')
    expect(wrapper.find('[data-testid="agent-one-click-upgrade"]').exists()).toBe(false)
    wrapper.unmount()
  })

})
