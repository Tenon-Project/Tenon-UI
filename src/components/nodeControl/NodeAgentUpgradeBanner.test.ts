import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import zhCN from '@/i18n/locales/zh-CN'

const apiMocks = vi.hoisted(() => ({
  listAgentReleasesApi: vi.fn(),
  listNodeAgentUpgradeOperationsApi: vi.fn(),
  smartUpgradeNodeAgentApi: vi.fn(),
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
})
