import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const apiMock = vi.hoisted(() => ({
  fetchActivityDetail: vi.fn(),
  fetchUsageSummary: vi.fn(),
  listActivities: vi.fn(),
  listAgentAuditDetails: vi.fn(),
  listAgentAuditSessions: vi.fn(),
  listSessionRequests: vi.fn(),
}))

vi.mock('../services/agentConfigApi', () => apiMock)
vi.mock('@tanstack/vue-virtual', async () => {
  const { computed } = await import('vue')
  return {
    useVirtualizer: (options: { value: { count: number } }) => computed(() => ({
      getVirtualItems: () => Array.from({ length: options.value.count }, (_, index) => ({ index, start: index * 22 })),
      getTotalSize: () => options.value.count * 22,
      scrollToIndex: vi.fn(),
      measureElement: vi.fn(),
      measure: vi.fn(),
    })),
  }
})

const { default: AuditLogViewer } = await import('./AuditLogViewer.vue')

const VuetifyStubs = {
  'v-alert': { template: '<div data-stub="v-alert"><slot /></div>' },
  'v-btn': {
    template: '<button type="button" v-bind="$attrs" @click="$emit(\'click\', $event)"><slot /></button>',
  },
  'v-btn-toggle': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div data-stub="v-btn-toggle"><slot /></div>',
  },
  'v-card': { template: '<div data-stub="v-card"><slot /></div>' },
  'v-card-text': { template: '<div data-stub="v-card-text"><slot /></div>' },
  'v-chip': { template: '<span data-stub="v-chip"><slot /></span>' },
  'v-dialog': {
    props: ['modelValue'],
    template: '<div v-if="modelValue" data-stub="v-dialog"><slot /></div>',
  },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<i><slot /></i>' },
  'v-pagination': { template: '<nav data-stub="v-pagination" />' },
  'v-progress-circular': { template: '<span data-stub="spinner" />' },
  'v-select': {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template: '<select />',
  },
  'v-switch': {
    props: ['modelValue', 'label'],
    emits: ['update:modelValue'],
    template: '<label><input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', !modelValue)" />{{ label }}</label>',
  },
  'v-tab': {
    props: ['value'],
    template: '<button type="button" data-stub="v-tab"><slot /></button>',
  },
  'v-table': { template: '<table><slot /></table>' },
  'v-tabs': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div data-stub="v-tabs"><slot /><button data-test="select-payload" @click="$emit(\'update:modelValue\', \'payload\')">报文数据</button></div>',
  },
  'v-text-field': {
    props: ['modelValue', 'placeholder'],
    emits: ['update:modelValue'],
    template: '<input :value="modelValue" :placeholder="placeholder" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
}

function mountViewer() {
  return mount(AuditLogViewer, {
    props: { apiBase: '/api/agent' },
    global: {
      plugins: [createAgentCoreI18n()],
      stubs: VuetifyStubs,
    },
  })
}

describe('AuditLogViewer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    apiMock.fetchUsageSummary.mockResolvedValue({
      requests: 12,
      input_tokens: 4500,
      output_tokens: 1200,
      cached_tokens: 900,
      reasoning_tokens: 300,
      duration_ms: 8200,
      stored_bytes: 2048,
      shared_bytes: 4096,
      with_audit: 5,
      cost: 0.0125,
      by_model: [],
    })
    apiMock.listActivities.mockResolvedValue({
      list: [
        {
          id: '101',
          session_id: '7',
          session_title: '节点巡检会话',
          run_id: '55',
          purpose: 'chat',
          provider_key: 'openai',
          model_name: 'qwen3-coder',
          input_tokens: 1000,
          output_tokens: 250,
          cached_tokens: 400,
          reasoning_tokens: 40,
          duration_ms: 1800,
          first_token_ms: 300,
          streamed: true,
          status: 'success',
          estimated_cost: '0.0025',
          cost_estimated: true,
          created_at: '2026-11-15T02:00:00Z',
          has_request_body: true,
          has_response_body: true,
          has_audit: true,
        },
        {
          id: '102',
          session_id: '8',
          session_title: '旧占位会话',
          run_id: '56',
          purpose: 'chat',
          provider_key: 'openai',
          model_name: 'gpt-4o-mini',
          input_tokens: 500,
          output_tokens: 80,
          cached_tokens: 0,
          reasoning_tokens: 0,
          duration_ms: 900,
          first_token_ms: null,
          streamed: false,
          status: 'success',
          created_at: '2026-11-15T01:00:00Z',
          has_request_body: false,
          has_response_body: false,
          has_audit: false,
        },
      ],
      maxPage: 1,
      currentPage: 1,
      total: 2,
    })
    apiMock.listAgentAuditSessions.mockResolvedValue([
      {
        id: '7',
        session_id: '7',
        session_title: '节点巡检会话',
        event_count: 3,
        tool_call_count: 2,
        approval_count: 1,
        highest_risk_level: 'write',
        latest_action: 'restart_service',
        latest_status: 'completed',
        last_event_at: '2026-11-15T02:00:00Z',
      },
    ])
  })

  it('加载近 7 天 KPI 与请求列表，并在点击行后打开完整对话审计弹窗', async () => {
    apiMock.fetchActivityDetail.mockResolvedValue({
      activity: {
        id: '101',
        session_id: '7',
        session_title: '节点巡检会话',
        run_id: '55',
        purpose: 'chat',
        provider_key: 'openai',
        model_name: 'qwen3-coder',
        input_tokens: 1000,
        output_tokens: 250,
        cached_tokens: 400,
        reasoning_tokens: 40,
        duration_ms: 1800,
        first_token_ms: 300,
        streamed: true,
        status: 'success',
        estimated_cost: '0.0025',
        cost_estimated: true,
        created_at: '2026-11-15T02:00:00Z',
        request_bytes: 2000,
        response_bytes: 500,
        stored_bytes: 500,
        shared_bytes: 2000,
      },
      audit: {
        request_id: 'activity:101',
        request_hash: 'h1',
        response_hash: 'h2',
        request_blocks: ['h1'],
        response_blocks: ['h2'],
        request_bytes: 2000,
        response_bytes: 500,
        stored_bytes: 500,
        shared_bytes: 2000,
        complete: true,
        has_request_body: true,
        has_response_body: true,
        retention_expires_at: '2026-12-15T00:00:00Z',
      },
      request_body: [[{ kind: 'request', parts: [{ part_kind: 'user-prompt', content: '查看负载情况' }] }]],
      request_body_status: 'ok',
      response_body: [[{ kind: 'response', parts: [{ part_kind: 'text', content: '当前平均负载为 0.42。' }] }]],
      response_body_status: 'ok',
      session_stats: null,
      events: [],
    })

    const wrapper = mountViewer()
    await flushPromises()

    expect(wrapper.text()).toContain('节点巡检会话')
    expect(wrapper.text()).toContain('qwen3-coder')
    expect(wrapper.text()).toContain('已存正文')
    expect(wrapper.text()).toContain('仅元数据')

    const rows = wrapper.findAll('[data-test="llm-audit-request-row"]')
    expect(rows).toHaveLength(2)

    await rows[0].trigger('click')
    await flushPromises()

    expect(apiMock.fetchActivityDetail).toHaveBeenCalledWith('/api/agent', '101', expect.any(String))
    const dialog = wrapper.find('[data-test="llm-audit-detail-dialog"]')
    expect(dialog.exists()).toBe(true)
    expect(dialog.text()).toContain('查看负载情况')
    expect(dialog.text()).toContain('当前平均负载为 0.42。')
    await dialog.find('[data-test="select-payload"]').trigger('click')
    await flushPromises()
    const bodyViewers = dialog.findAll('.tenon-log-viewer')
    expect(bodyViewers).toHaveLength(2)
    expect(bodyViewers[0].text()).toContain('查看负载情况')
    expect(bodyViewers[1].text()).toContain('当前平均负载为 0.42。')
    expect(dialog.find('input[type="search"]').exists()).toBe(false)
    expect(apiMock.fetchActivityDetail).toHaveBeenCalledTimes(1)
    wrapper.unmount()

  })

  it('打开无正文占位记录时优雅展示提示而非报错', async () => {
    apiMock.fetchActivityDetail.mockResolvedValue({
      activity: {
        id: '102',
        session_id: '8',
        session_title: '旧占位会话',
        run_id: '56',
        purpose: 'chat',
        provider_key: 'openai',
        model_name: 'gpt-4o-mini',
        input_tokens: 500,
        output_tokens: 80,
        cached_tokens: 0,
        reasoning_tokens: 0,
        duration_ms: 900,
        first_token_ms: null,
        streamed: false,
        status: 'success',
        created_at: '2026-11-15T01:00:00Z',
      },
      audit: {
        request_id: 'activity:102',
        request_hash: '',
        response_hash: '',
        request_blocks: [],
        response_blocks: [],
        request_bytes: 0,
        response_bytes: 0,
        stored_bytes: 0,
        shared_bytes: 0,
        complete: false,
        has_request_body: false,
        has_response_body: false,
        retention_expires_at: '',
      },
      request_body: ['不应显示的意外正文'],
      request_body_status: 'placeholder',
      response_body: ['不应显示的过期正文'],
      response_body_status: 'missing_or_expired',
      session_stats: null,
      events: [],
    })

    const wrapper = mountViewer()
    await flushPromises()

    const rows = wrapper.findAll('[data-test="llm-audit-request-row"]')
    await rows[1].trigger('click')
    await flushPromises()

    const banner = wrapper.find('[data-test="audit-body-placeholder-banner"]')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toContain('未采集该请求的完整报文正文')
    const dialog = wrapper.find('[data-test="llm-audit-detail-dialog"]')
    await dialog.find('[data-test="select-payload"]').trigger('click')
    await flushPromises()
    expect(dialog.findAll('.tenon-log-viewer')).toHaveLength(0)
    expect(dialog.text()).not.toContain('不应显示')
    wrapper.unmount()

  })

  it('does not restore stale authorized content after the user opens another audit detail', async () => {
    const buildDetail = (id: string, text: string) => ({
      activity: { id, model_name: id, status: 'success', input_tokens: 0, output_tokens: 0, duration_ms: 0 },
      audit: {
        request_id: id, request_blocks: ['hash'], response_blocks: [], request_bytes: 0,
        response_bytes: 0, stored_bytes: 0, complete: true,
      },
      request_body: [text],
      request_body_status: 'ok',
      response_body: [],
      response_body_status: 'placeholder',
      events: [],
    })
    let resolveOld!: (value: unknown) => void
    apiMock.fetchActivityDetail.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
      .mockResolvedValueOnce(buildDetail('102', 'current payload'))
    const wrapper = mountViewer()
    await flushPromises()
    const rows = wrapper.findAll('[data-test="llm-audit-request-row"]')
    await rows[0].trigger('click')
    await rows[1].trigger('click')
    await flushPromises()
    resolveOld(buildDetail('101', 'stale payload'))
    await flushPromises()
    const dialog = wrapper.find('[data-test="llm-audit-detail-dialog"]')
    await dialog.find('[data-test="select-payload"]').trigger('click')
    await flushPromises()
    expect(dialog.findAll('.tenon-log-viewer')).toHaveLength(1)
    expect(dialog.text()).toContain('current payload')
    expect(dialog.text()).not.toContain('stale payload')
    await dialog.find('button[aria-label="关闭"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.tenon-log-viewer').exists()).toBe(false)
    wrapper.unmount()
  })

})
