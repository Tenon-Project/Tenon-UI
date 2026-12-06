import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { i18n } from '@/i18n'

vi.mock('@/shared/api/node_manager', () => ({
  getNodeSystemOperationSummaryApi: vi.fn(),
  submitNodeSystemOperationApi: vi.fn(),
}))
vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: vi.fn(), showError: vi.fn() },
}))

import NodeSystemOperations from './nodeSystemOperations.vue'
import { getNodeSystemOperationSummaryApi } from '@/shared/api/node_manager'

const stubs = {
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled"><slot /></button>' },
  VChip: { template: '<span><slot /></span>' },
  VDialog: { template: '<div><slot /></div>' },
  VCard: { template: '<section><slot /></section>' },
  VCardTitle: { template: '<h3><slot /></h3>' },
  VCardText: { template: '<div><slot /></div>' },
  VCardActions: { template: '<div><slot /></div>' },
  VSpacer: true,
  VAlert: { template: '<div><slot /></div>' },
  VTextField: true,
}

describe('nodeSystemOperations', () => {
  const originalLocale = i18n.global.locale.value

  afterEach(() => {
    i18n.global.locale.value = originalLocale
    vi.clearAllMocks()
  })

  it('does not repeat the global node state while the node is offline', () => {
    i18n.global.locale.value = 'zh-CN'
    const wrapper = mount(NodeSystemOperations, {
      props: { nodeUuid: 'node-1', nodeName: 'node-1', online: false },
      global: { plugins: [i18n], stubs, directives: { permission: () => undefined } },
    })

    expect(wrapper.text()).not.toContain('节点离线')
    expect(wrapper.find('.node-system-operations__actions').exists()).toBe(false)
  })

  it('does not render a duplicate operation state in other locales either', () => {
    i18n.global.locale.value = 'en'
    const wrapper = mount(NodeSystemOperations, {
      props: { nodeUuid: 'node-1', nodeName: 'node-1', online: false },
      global: { plugins: [i18n], stubs, directives: { permission: () => undefined } },
    })

    expect(wrapper.text()).not.toContain('Node system operations')
    expect(wrapper.text()).not.toContain('offline')
  })

  it('uses the unwrapped HTTP response when enabling a confirmed reboot', async () => {
    vi.mocked(getNodeSystemOperationSummaryApi).mockResolvedValue({
      data: { running_task_count: 0, system_operation_enabled: true },
    } as never)
    const wrapper = mount(NodeSystemOperations, {
      props: { nodeUuid: 'node-1', nodeName: 'node-1', online: true },
      global: { plugins: [i18n], stubs, directives: { permission: () => undefined } },
    })

    await wrapper.findAll('button')[0].trigger('click')
    await flushPromises()

    expect(wrapper.findAll('button').at(-1)?.attributes('disabled')).toBeUndefined()
  })

  it('loads the summary on mount and disables system actions for running tasks or an active operation', async () => {
    vi.mocked(getNodeSystemOperationSummaryApi).mockResolvedValue({
      data: { running_task_count: 2, system_operation_enabled: true, active_operation_status: 'executing' },
    } as never)
    const wrapper = mount(NodeSystemOperations, {
      props: { nodeUuid: 'node-1', nodeName: 'node-1', online: true },
      global: { plugins: [i18n], stubs, directives: { permission: () => undefined } },
    })

    await flushPromises()
    expect(getNodeSystemOperationSummaryApi).toHaveBeenCalledWith('node-1')
    expect(wrapper.text()).toContain('The node has 2 running tasks, so no system operation can be submitted.')
    expect(wrapper.findAll('button').slice(0, 2).every(button => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('includes plugin-managed workloads in the displayed blocking count', async () => {
    vi.mocked(getNodeSystemOperationSummaryApi).mockResolvedValue({
      data: { running_task_count: 0, plugin_running_task_count: 3, system_operation_enabled: true },
    } as never)
    const wrapper = mount(NodeSystemOperations, {
      props: { nodeUuid: 'node-1', nodeName: 'node-1', online: true },
      global: { plugins: [i18n], stubs, directives: { permission: () => undefined } },
    })

    await flushPromises()
    expect(wrapper.text()).toContain('The node has 3 running tasks, so no system operation can be submitted.')
    expect(wrapper.findAll('button').slice(0, 2).every(button => button.attributes('disabled') !== undefined)).toBe(true)
  })
})
