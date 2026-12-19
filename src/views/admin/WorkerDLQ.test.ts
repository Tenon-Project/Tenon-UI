import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getWorkerStatsApi: vi.fn(),
  listWorkerDLQApi: vi.fn(),
  retryWorkerDLQApi: vi.fn(),
  ackWorkerDLQApi: vi.fn(),
}))

const i18nMock = vi.hoisted(() => {
  const translations: Record<string, string> = {
    'workers.dlq.handlerName': '处理器：{name}',
    'workers.dlq.taskTypes.pluginNodeBundleSync': '节点插件同步',
    'workers.dlq.statuses.failed': '失败',
    'workers.dlq.breakerStates.open': '打开',
  }
  const t = (key: string, params?: Record<string, unknown>) => {
    const template = translations[key]
    if (!template) return `${key}${params ? JSON.stringify(params) : ''}`
    return Object.entries(params || {}).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      template,
    )
  }
  return {
    t,
    te: (key: string) => Object.prototype.hasOwnProperty.call(translations, key),
    locale: { value: 'zh-CN' },
  }
})

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => i18nMock,
  }
})

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: vi.fn(),
    showError: vi.fn(),
  },
}))

vi.mock('@/shared/api/workers', () => ({
  getWorkerStatsApi: (...args: any[]) => mocks.getWorkerStatsApi(...args),
  listWorkerDLQApi: (...args: any[]) => mocks.listWorkerDLQApi(...args),
  retryWorkerDLQApi: (...args: any[]) => mocks.retryWorkerDLQApi(...args),
  ackWorkerDLQApi: (...args: any[]) => mocks.ackWorkerDLQApi(...args),
}))

import WorkerDLQ from './WorkerDLQ.vue'

const stubs = {
  'v-container': { template: '<main><slot /></main>' },
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-icon': { template: '<i />' },
  'v-alert': { template: '<div role="alert"><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-empty-state': { props: ['title'], template: '<div data-testid="empty-state">{{ title }}</div>' },
  'v-pagination': { props: ['modelValue', 'length'], template: '<nav data-testid="dlq-pagination">{{ length }}</nav>' },
  'v-data-table': {
    props: ['items'],
    template: `
      <section data-testid="dlq-table">
        <div v-for="item in items" :key="item.task_id">
          <slot name="item.task_type" :item="item">{{ item.task_type }}</slot>
          |
          <slot name="item.status" :item="item">{{ item.status }}</slot>
          |
          <slot name="item.failed_at" :item="item">{{ item.failed_at }}</slot>
          |
          {{ item.task_id }}|{{ item.error }}
        </div>
      </section>
    `,
  },
}

async function mountPage() {
  const wrapper = mount(WorkerDLQ, {
    global: {
      mocks: { $t: i18nMock.t },
      stubs,
    },
  })
  await flushPromises()
  return wrapper
}

describe('WorkerDLQ', () => {
  beforeEach(() => {
    mocks.getWorkerStatsApi.mockReset()
    mocks.listWorkerDLQApi.mockReset()
    mocks.retryWorkerDLQApi.mockReset()
    mocks.ackWorkerDLQApi.mockReset()
    mocks.getWorkerStatsApi.mockResolvedValue({
      data: {
        queues: [{ name: 'default', pending: 2 }],
        handler_count: 1,
        handlers: ['tests.handler'],
        dlq: { count: 1, recent: [] },
        runtime: {
          mode: 'embedded',
          embedded_queues: ['default', 'telemetry'],
          embedded_max_concurrent: 2,
          embedded_poll_interval: 1,
          embedded_poll_timeout: 1,
        },
        retry_policies: {
          default: { max_attempts: 3, base_delay_ms: 500, max_delay_ms: 30000, backoff_factor: 2, jitter: true },
          fast: { max_attempts: 2, base_delay_ms: 100, max_delay_ms: 2000, backoff_factor: 2, jitter: true },
          aggressive: { max_attempts: 5, base_delay_ms: 1000, max_delay_ms: 60000, backoff_factor: 2, jitter: true },
        },
        degradation: {
          policy: { queue_full_threshold: 10000, dependency_check_interval: 30 },
          circuit_breakers: [{
            name: 'tdengine',
            state: 'open',
            available: false,
            failure_count: 5,
            failure_threshold: 5,
            recovery_timeout: 30,
            last_failure_ts: 1783100000,
          }],
        },
      },
    })
  })

  it('renders worker dead-letter records from the paginated list response', async () => {
    mocks.listWorkerDLQApi.mockResolvedValue({
      data: {
        list: [{
          task_id: 'task-1',
          task_type: 'plugin.node_bundle.sync',
          queue: 'default',
          status: 'failed',
          failed_at: '2026-07-13T17:25:03.674594',
          error: 'boom',
        }],
        maxPage: 1,
        currentPage: 1,
      },
    })

    const wrapper = await mountPage()

    expect(mocks.listWorkerDLQApi).toHaveBeenCalledWith(1, 100)
    expect(wrapper.text()).toContain('task-1|boom')
    expect(wrapper.text()).toContain('节点插件同步')
    expect(wrapper.text()).toContain('失败')
    expect(wrapper.text()).not.toContain('2026-07-13T17:25:03.674594')
    expect(wrapper.text()).not.toContain('plugin.node_bundle.sync')
  })

  it('renders runtime mode, retry policy, and circuit breaker state from stats', async () => {
    mocks.listWorkerDLQApi.mockResolvedValue({ data: { list: [], maxPage: 0, currentPage: 1 } })

    const wrapper = await mountPage()

    expect(wrapper.text()).toContain('workers.dlq.stats.runtime')
    expect(wrapper.text()).toContain('workers.dlq.modes.embedded')
    expect(wrapper.text()).toContain('默认 · 遥测数据')
    expect(wrapper.text()).toContain('workers.dlq.retryPolicies.default')
    expect(wrapper.text()).toContain('workers.dlq.stats.attempts{"count":3}')
    expect(wrapper.text()).toContain('workers.dlq.stats.circuitBreakers')
    expect(wrapper.text()).toContain('时序数据库')
    // 熔断 chip 只展示状态：可用性由状态唯一决定，不再重复
    expect(wrapper.text()).toContain('打开')
    expect(wrapper.text()).not.toContain('workers.dlq.stats.unavailable')
  })

  it('keeps the table empty when the paginated list is empty', async () => {
    mocks.listWorkerDLQApi.mockResolvedValue({ data: { list: [], maxPage: 0, currentPage: 1 } })

    const wrapper = await mountPage()

    expect(wrapper.find('[data-testid="dlq-table"]').text()).not.toContain('undefined')
  })

  it('does not accept the old items response shape as data rows', async () => {
    mocks.listWorkerDLQApi.mockResolvedValue({
      data: {
        count: 1,
        items: [{ task_id: 'task-old', task_type: 'tests.handler', queue: 'default', error: 'old' }],
      },
    })

    const wrapper = await mountPage()

    expect(wrapper.text()).not.toContain('task-old')
  })

  it('does not display a raw transport error from worker administration APIs', async () => {
    mocks.getWorkerStatsApi.mockRejectedValue(new Error('redis://internal.example:6379 failure'))
    mocks.listWorkerDLQApi.mockResolvedValue({ data: { list: [], maxPage: 0, currentPage: 1 } })

    const wrapper = await mountPage()

    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('internal.example')
  })
})
