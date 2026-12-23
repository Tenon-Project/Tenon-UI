import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  getNodePerformanceRecordsApi: vi.fn(),
}))

vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: vi.fn(), showError: vi.fn(), showWarning: vi.fn() },
}))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

import nodePerformanceRecord from './nodePerformanceRecord.vue'

const stubs = {
  cpu_performance_record: true,
  memory_performance_record: true,
  disk_io_performance_record: true,
  loadavg_performance_record: true,
  network_performance_record: true,
  accelerator_performance_record: true,
  NodePanelState: true,
  VIcon: true,
  VAlert: { template: '<div><slot /></div>' },
  VProgressLinear: { template: '<div data-testid="perf-progress" />' },
  VSkeletonLoader: true,
  VSelect: true,
  VBtnToggle: { props: ['modelValue'], template: '<div><slot /></div>' },
  VBtn: {
    props: ['loading', 'value'],
    emits: ['click'],
    template: '<button :data-value="value" :data-loading="String(Boolean(loading))" @click="$emit(\'click\')"><slot /></button>',
  },
}

const makePayload = (start: string, end: string) => ({
  data: {
    device: '_all',
    start_time: start,
    end_time: end,
    usage_data: [
      {
        timestamp: end,
        cpu_usage: 25,
        memory_used: 4 * 1024 ** 3,
        memory_total: 16 * 1024 ** 3,
        disk_io_read_bytes: 100,
        disk_io_write_bytes: 200,
        network_usage: [{ name: '_all', bytes_sent: 10, bytes_recv: 20 }],
        system_loadavg: { one_minute: 0.5, five_minute: 0.4, fifteen_minute: 0.3, processor_count: 4 },
        accelerator_usage: [],
      },
    ],
  },
})

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state,
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('nodePerformanceRecord sliding window auto-refresh', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T10:10:45.000Z'))
    setVisibility('visible')
    api.getNodePerformanceRecordsApi.mockReset()
    api.getNodePerformanceRecordsApi.mockImplementation(async (_uuid, params) =>
      makePayload(params.start_time, params.end_time),
    )
  })

  afterEach(() => {
    setVisibility('visible')
    vi.useRealTimers()
  })

  it('requests exact second-precision UTC ISO bounds and slides the 24h window every 30s', async () => {
    const wrapper = mount(nodePerformanceRecord, {
      props: { node_uuid: 'node-1' },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(1)
    const firstParams = api.getNodePerformanceRecordsApi.mock.calls[0][1]
    expect(firstParams.end_time).toBe('2026-12-21T10:10:45.000Z')
    expect(firstParams.start_time).toBe('2026-12-20T10:10:45.000Z')

    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()

    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(2)
    const secondParams = api.getNodePerformanceRecordsApi.mock.calls[1][1]
    expect(secondParams.end_time).toBe('2026-12-21T10:11:15.000Z')
    expect(secondParams.start_time).toBe('2026-12-20T10:11:15.000Z')

    // 背景滑动刷新不应触发顶部刷新进度条。
    expect(wrapper.find('[data-testid="perf-progress"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('uses a faster 15s sliding interval for the 1h preset and stops when switching to custom', async () => {
    const wrapper = mount(nodePerformanceRecord, {
      props: { node_uuid: 'node-1' },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    await wrapper.find('button[data-value="1h"]').trigger('click')
    await flushPromises()
    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(2)
    expect(api.getNodePerformanceRecordsApi.mock.calls[1][1]).toEqual({
      device: '_all',
      start_time: '2026-12-21T09:10:45.000Z',
      end_time: '2026-12-21T10:10:45.000Z',
    })

    await vi.advanceTimersByTimeAsync(15_000)
    await flushPromises()
    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(3)
    expect(api.getNodePerformanceRecordsApi.mock.calls[2][1].end_time).toBe('2026-12-21T10:11:00.000Z')

    await wrapper.find('[data-testid="perf-preset-custom"]').trigger('click')
    await vi.advanceTimersByTimeAsync(120_000)
    await flushPromises()
    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(3)
    wrapper.unmount()
  })

  it('pauses sliding refreshes while document is hidden and catches up on visibility restore', async () => {
    const wrapper = mount(nodePerformanceRecord, {
      props: { node_uuid: 'node-1' },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()
    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(1)

    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(120_000)
    await flushPromises()
    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(1)

    setVisibility('visible')
    await flushPromises()
    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(2)
    expect(api.getNodePerformanceRecordsApi.mock.calls[1][1].end_time).toBe('2026-12-21T10:12:45.000Z')
    wrapper.unmount()
  })

  it('stops auto-refresh after unmount', async () => {
    const wrapper = mount(nodePerformanceRecord, {
      props: { node_uuid: 'node-1' },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()
    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(1)

    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(120_000)
    await flushPromises()
    expect(api.getNodePerformanceRecordsApi).toHaveBeenCalledTimes(1)
  })
})
