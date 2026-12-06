import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  createNodeSystemLogQueryApi: vi.fn(), getNodeSystemLogQueryApi: vi.fn(), downloadNodeSystemLogApi: vi.fn(),
}))
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))

import NodeSystemLogs from './NodeSystemLogs.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' },
  VCardText: { template: '<div><slot /></div>' }, VAlert: { template: '<div><slot /></div>' },
  VSelect: true, VTextField: true,
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  VIcon: true,
}

describe('NodeSystemLogs', () => {
  beforeEach(() => {
    api.createNodeSystemLogQueryApi.mockResolvedValue({ data: { data: {
      export_id: 'export-1', status: 'succeeded', source: 'agent', service_id: '', contains: '',
      since_minutes: 60, limit: 200, result: { entries: ['redacted line'] }, error_message: '',
    } } })
    api.downloadNodeSystemLogApi.mockResolvedValue(new Blob(['{}'], { type: 'application/json' }))
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:export'), revokeObjectURL: vi.fn() })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('offers export only after a successful constrained query and uses the shared API', async () => {
    const wrapper = mount(NodeSystemLogs, { props: { nodeUuid: 'node-1', online: true }, global: { stubs } })
    await wrapper.find('[data-testid="system-log-query"]').trigger('click')
    await flushPromises()
    expect(api.createNodeSystemLogQueryApi).toHaveBeenCalledWith('node-1', expect.objectContaining({ severity: '' }))
    await wrapper.find('[data-testid="system-log-download"]').trigger('click')
    await flushPromises()
    expect(api.downloadNodeSystemLogApi).toHaveBeenCalledWith('node-1', 'export-1')
  })
})
