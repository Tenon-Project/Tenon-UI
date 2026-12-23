import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import zhCN from '@/i18n/locales/zh-CN'

const testI18n = createI18n({ legacy: false, globalInjection: true, locale: 'zh-CN', fallbackLocale: 'zh-CN', messages: { 'zh-CN': zhCN } })

const api = vi.hoisted(() => ({
  createNodeNetworkDiagnosticApi: vi.fn(), getNodeNetworkDiagnosticApi: vi.fn(), listNodeNetworkDiagnosticsApi: vi.fn(),
}))
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))

import NodeNetworkDiagnostics from './NodeNetworkDiagnostics.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' },
  VCardText: { template: '<div><slot /></div>' }, VAlert: { template: '<div><slot /></div>' },
  VSelect: { props: ['modelValue'], template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option value="dns">DNS</option><option value="tcp">TCP</option><option value="tls">TLS</option><option value="http">HTTP</option><option value="https">HTTPS</option><option value="route">路由</option><option value="mtu">MTU</option><option value="ntp">NTP</option><option value="time">时间</option></select>' },
  VTextField: { props: ['modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  VChip: { template: '<span><slot /></span>' },
  VTable: { template: '<table><slot /></table>' },
  VIcon: true,
}

describe('NodeNetworkDiagnostics', () => {
  beforeEach(() => {
    api.listNodeNetworkDiagnosticsApi.mockResolvedValue({ data: { items: [] } })
    api.createNodeNetworkDiagnosticApi.mockResolvedValue({ data: { data: {
      run_id: 'e8fb14a1-208f-4fde-9d03-c58d0ecfc7f2', request_id: 'ec19e9c7-8225-48c5-a4a4-77f74de0c8f3',
      node_uuid: 'node-1', kind: 'dns', target: 'example.com', port: 0, timeout_seconds: 5,
      status: 'sent', result: {}, error_code: '', error_message: '', created_at: '', sent_at: null, completed_at: null,
    } } })
  })

  it('does not expose a runnable action while the node is offline', () => {
    const wrapper = mount(NodeNetworkDiagnostics, { props: { nodeUuid: 'node-1', online: false }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    expect(wrapper.text()).not.toContain(zhCN.node.control.networkDiagnostics.hint)
    expect(wrapper.find('[data-testid="network-diagnostics-submit"]').attributes('disabled')).toBeDefined()
  })

  it('submits a structured DNS request and renders the dispatched state', async () => {
    const wrapper = mount(NodeNetworkDiagnostics, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    await wrapper.find('input').setValue('example.com')
    await wrapper.find('[data-testid="network-diagnostics-submit"]').trigger('click')
    await flushPromises()
    expect(api.createNodeNetworkDiagnosticApi).toHaveBeenCalledWith('node-1', expect.objectContaining({ kind: 'dns', target: 'example.com', port: 0 }))
    expect(wrapper.text()).toContain('状态：已下发')
  })

  it('submits a Panel clock diagnostic without exposing a target field', async () => {
    const wrapper = mount(NodeNetworkDiagnostics, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    api.createNodeNetworkDiagnosticApi.mockResolvedValue({ data: { data: {
      run_id: 'e8fb14a1-208f-4fde-9d03-c58d0ecfc7f2', request_id: 'ec19e9c7-8225-48c5-a4a4-77f74de0c8f3',
      node_uuid: 'node-1', kind: 'time', target: 'panel', port: 0, timeout_seconds: 5,
      status: 'succeeded', result: { clock_offset_ms: 300001, time_synchronization_state: 'unsynchronized' },
      error_code: '', error_message: '', created_at: '', sent_at: null, completed_at: '',
    } } })
    await wrapper.find('select').setValue('time')
    await wrapper.find('[data-testid="network-diagnostics-submit"]').trigger('click')
    await flushPromises()
    expect(api.createNodeNetworkDiagnosticApi).toHaveBeenCalledWith('node-1', expect.objectContaining({ kind: 'time', target: '', port: 0 }))
    expect(wrapper.findAll('input')).toHaveLength(1)
    expect(wrapper.text()).toContain('节点时钟较 Panel 快 300001ms')
    expect(wrapper.text()).toContain('节点时间同步服务未同步')
  })

  it('submits HTTPS with only the fixed host and port fields', async () => {
    const wrapper = mount(NodeNetworkDiagnostics, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    await wrapper.find('select').setValue('https')
    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('example.com')
    await inputs[1].setValue('443')
    await wrapper.find('[data-testid="network-diagnostics-submit"]').trigger('click')
    await flushPromises()
    expect(api.createNodeNetworkDiagnosticApi).toHaveBeenCalledWith('node-1', expect.objectContaining({ kind: 'https', target: 'example.com', port: 443 }))
  })

  it('submits NTP against a structured host without exposing a port field', async () => {
    const wrapper = mount(NodeNetworkDiagnostics, { props: { nodeUuid: 'node-1', online: true }, global: { plugins: [testI18n], stubs, directives: { permission: {} } } })
    await wrapper.find('select').setValue('ntp')
    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('ntp.example.com')
    await wrapper.find('[data-testid="network-diagnostics-submit"]').trigger('click')
    await flushPromises()
    expect(api.createNodeNetworkDiagnosticApi).toHaveBeenCalledWith('node-1', expect.objectContaining({ kind: 'ntp', target: 'ntp.example.com', port: 0 }))
    expect(wrapper.findAll('input')).toHaveLength(2)
  })
})
