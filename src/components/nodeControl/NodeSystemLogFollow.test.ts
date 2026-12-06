import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ createNodeSystemLogFollowApi: vi.fn(), stopNodeSystemLogFollowApi: vi.fn() }))
const realtime = vi.hoisted(() => ({ handler: undefined as ((event: Record<string, unknown>) => void) | undefined, close: vi.fn() }))
const notices = vi.hoisted(() => ({ showError: vi.fn() }))

vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/shared/realtime/nodeSystemLogFollowStream', () => ({
  NodeSystemLogFollowStreamClient: class {
    constructor(options: { onStatus?: (status: string) => void }) { options.onStatus?.('open') }
    onEvent(handler: (event: Record<string, unknown>) => void) { realtime.handler = handler }
    connect() { return Promise.resolve() }
    close() { realtime.close() }
  },
}))
vi.mock('@/scripts/utils/message', () => ({ default: { showError: notices.showError } }))

import NodeSystemLogFollow from './NodeSystemLogFollow.vue'

const stubs = {
  VSelect: true, VTextField: true, VAlert: { template: '<div><slot /></div>' },
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
}

describe('NodeSystemLogFollow', () => {
  beforeEach(() => {
    notices.showError.mockReset()
    api.createNodeSystemLogFollowApi.mockResolvedValue({ data: { data: {
      follow_id: 'follow-1', node_uuid: 'node-1', status: 'requested', source: 'agent', service_id: '', contains: '',
      max_seconds: 300, entry_count: 0, output_bytes: 0, last_sequence: 0, error_code: '', error_message: '',
      sse_path: '/api/nodes/system-logs/follows/follow-1/sse', sse_purpose: 'node_system_log_follow',
    } } })
    vi.stubGlobal('crypto', { randomUUID: vi.fn(() => 'follow-test-idempotency') })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('starts through the shared API and renders entries from the shared realtime client', async () => {
    const wrapper = mount(NodeSystemLogFollow, { props: { nodeUuid: 'node-1', online: true }, global: { stubs } })
    await wrapper.find('[data-testid="system-log-follow-start"]').trigger('click')
    await flushPromises()
    expect(api.createNodeSystemLogFollowApi).toHaveBeenCalledWith('node-1', expect.objectContaining({ source: 'agent', max_seconds: 300, idempotency_key: 'follow-test-idempotency' }))
    realtime.handler?.({ follow_id: 'follow-1', event: 'node.system_log.follow.entry', sequence: 1, entry: 'redacted line' })
    await flushPromises()
    expect(wrapper.text()).toContain('redacted line')
  })

  it('does not render node-controlled stream error text', async () => {
    const wrapper = mount(NodeSystemLogFollow, { props: { nodeUuid: 'node-1', online: true }, global: { stubs } })
    await wrapper.find('[data-testid="system-log-follow-start"]').trigger('click')
    await flushPromises()

    realtime.handler?.({
      follow_id: 'follow-1',
      event: 'node.system_log.follow.status',
      status: 'failed',
      error_code: 'NODE_RUNTIME_DIAGNOSTIC',
      error_message: 'https://internal.example/?token=should-not-render',
    })
    await flushPromises()

    expect(wrapper.text()).toContain('日志跟随失败，请稍后重试')
    expect(wrapper.text()).not.toContain('internal.example')
  })
})
