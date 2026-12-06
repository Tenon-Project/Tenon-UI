import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  currentRoute: {
    value: {
      query: {
        uuid: 'task-1',
      },
    },
  },
  getNodeResultListByUUIDApi: vi.fn(),
  getProgressApi: vi.fn(),
  getResultByResultUUIDApi: vi.fn(),
  retryFailedApi: vi.fn(),
  abortExecutionApi: vi.fn(),
  downloadResultApi: vi.fn(),
  confirmDialog: vi.fn(),
  showSuccess: vi.fn(),
  showApiErrorMsg: vi.fn(),
  streamClient: {
    onEvent: vi.fn(),
    connect: vi.fn(),
    close: vi.fn(),
  },
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    currentRoute: mocks.currentRoute,
  }),
}))

vi.mock('vue-i18n', () => ({
  createI18n: () => ({ global: { locale: { value: 'zh-CN' }, t: (key: string) => key } }),
  useI18n: () => ({
    t: (key: string) => key,
    te: () => false,
  }),
}))

vi.mock('@/shared/api/cluster_run', () => ({
  downloadResultApi: (...args: any[]) => mocks.downloadResultApi(...args),
  getNodeResultListByUUIDApi: (...args: any[]) => mocks.getNodeResultListByUUIDApi(...args),
  getProgressApi: (...args: any[]) => mocks.getProgressApi(...args),
  getResultByResultUUIDApi: (...args: any[]) => mocks.getResultByResultUUIDApi(...args),
  retryFailedApi: (...args: any[]) => mocks.retryFailedApi(...args),
  abortExecutionApi: (...args: any[]) => mocks.abortExecutionApi(...args),
}))

vi.mock('@/shared/realtime/clusterExecutionStream', () => ({
  createClusterExecutionStreamClient: vi.fn(() => mocks.streamClient),
}))

vi.mock('@/scripts/utils/confirmDialog', () => ({
  default: (...args: any[]) => mocks.confirmDialog(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: (...args: any[]) => mocks.showSuccess(...args),
    showApiErrorMsg: (...args: any[]) => mocks.showApiErrorMsg(...args),
  },
}))

vi.mock('@/components/cluster/cluster_run/CommandTerminal.vue', () => ({
  default: {
    template: '<div class="command-terminal" />',
    methods: {
      writeLine() {},
    },
  },
}))

vi.mock('@/components/cluster/cluster_run/SelectNodeResult.vue', () => ({
  default: {
    props: ['modelValue', 'nodes'],
    emits: ['update:modelValue'],
    template: '<select />',
  },
}))

const stubs = {
  'v-card': { template: '<section><slot /></section>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-btn': {
    props: ['loading'],
    emits: ['click'],
    template: '<button :disabled="loading" @click="$emit(\'click\', $event)"><slot /></button>',
  },
  'v-chip': { template: '<span><slot /></span>' },
  'v-icon': { template: '<i><slot /></i>' },
  'v-progress-linear': { template: '<div />' },
}

import ResultShow from './result_show.vue'

describe('cluster command result panel', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  beforeEach(() => {
    mocks.currentRoute.value = { query: { uuid: 'task-1' } }
    mocks.getNodeResultListByUUIDApi.mockReset()
    mocks.getProgressApi.mockReset()
    mocks.getResultByResultUUIDApi.mockReset()
    mocks.retryFailedApi.mockReset()
    mocks.abortExecutionApi.mockReset()
    mocks.downloadResultApi.mockReset()
    mocks.confirmDialog.mockReset()
    mocks.showSuccess.mockReset()
    mocks.showApiErrorMsg.mockReset()
    mocks.streamClient.onEvent.mockReset()
    mocks.streamClient.connect.mockReset()
    mocks.streamClient.close.mockReset()

    mocks.getNodeResultListByUUIDApi.mockResolvedValue({
      data: [{
        success: false,
        resultUuid: 'result-1',
        nodeName: 'node-a',
        status_code: null,
      }],
    })
    mocks.getProgressApi
      .mockResolvedValueOnce({ data: { phase: 'running', total_nodes: 1 } })
      .mockResolvedValue({ data: { phase: 'aborted', total_nodes: 1, abort_reason: 'stop' } })
    mocks.getResultByResultUUIDApi.mockResolvedValue({ data: { lines: [] } })
    mocks.abortExecutionApi.mockResolvedValue({ data: { status: 1 } })
    mocks.streamClient.connect.mockResolvedValue(undefined)
    mocks.confirmDialog.mockImplementation((_title: string, _text: string, callback: () => unknown) => callback())
  })

  it('calls the abort API from the running task toolbar', async () => {
    const wrapper = mount(ResultShow, {
      global: {
        stubs,
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    const abortButton = wrapper.findAll('button').find((button) => button.text().includes('cluster.execution.actions.abort'))
    expect(abortButton).toBeTruthy()

    await abortButton!.trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.confirmDialog).toHaveBeenCalledWith(
      'cluster.execution.actions.abort',
      'cluster.execution.messages.abortConfirm',
      expect.any(Function),
      'warning',
    )
    expect(mocks.abortExecutionApi).toHaveBeenCalledWith('task-1', 'cluster.execution.messages.abortReason')
    expect(mocks.streamClient.close).toHaveBeenCalled()
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, 'cluster.execution.messages.abortSuccess')
  })

  it('falls back to abortable shared polling when the realtime stream fails', async () => {
    vi.useFakeTimers()
    mocks.getProgressApi.mockReset()
    mocks.getProgressApi.mockResolvedValue({ data: { phase: 'running', total_nodes: 1 } })
    mocks.streamClient.connect.mockRejectedValueOnce(new Error('stream unavailable'))
    const wrapper = mount(ResultShow, {
      global: {
        stubs,
      },
    })

    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(3000)

    const progressSignal = mocks.getProgressApi.mock.calls
      .map(call => call[1])
      .find((signal): signal is AbortSignal => signal instanceof AbortSignal)
    const resultSignal = mocks.getNodeResultListByUUIDApi.mock.calls
      .map(call => call[1])
      .find((signal): signal is AbortSignal => signal instanceof AbortSignal)
    expect(progressSignal).toBeDefined()
    expect(resultSignal).toBe(progressSignal)

    wrapper.unmount()
    expect(progressSignal?.aborted).toBe(true)
  })
})
