import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getInfo: vi.fn(),
  openStream: vi.fn(),
  retryFailed: vi.fn(),
}))

vi.mock('@/shared/api/cluster_file_send', () => ({
  default: {
    get_file_send_task_info: (...args: any[]) => mocks.getInfo(...args),
    open_file_send_progress_stream: (...args: any[]) => mocks.openStream(...args),
    retry_failed: (...args: any[]) => mocks.retryFailed(...args),
  },
}))

vi.mock('@/components/nodeGroup/group_file_send/info/file_list.vue', () => ({
  default: { name: 'FileListStub', template: '<div />' },
}))

import FileSendInfo from './info.vue'

const stubs = {
  'v-alert': { template: '<div class="alert"><slot /></div>' },
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-card-title': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-dialog': { template: '<div><slot /></div>' },
  'v-empty-state': { template: '<div class="empty-state" />' },
  'v-expansion-panel': { template: '<div><slot /></div>' },
  'v-expansion-panel-text': { template: '<div><slot /></div>' },
  'v-expansion-panel-title': { template: '<div><slot /></div>' },
  'v-expansion-panels': { template: '<div><slot /></div>' },
  'v-progress-linear': { template: '<div />' },
  'v-skeleton-loader': { template: '<div class="skeleton" />' },
  'v-tab': { template: '<button><slot /></button>' },
  'v-table': { template: '<table><slot /></table>' },
  'v-tabs': { template: '<div><slot /></div>' },
  'v-window': { template: '<div><slot /></div>' },
  'v-window-item': { template: '<div><slot /></div>' },
}

function mountInfo() {
  return shallowMount(FileSendInfo, {
    props: {
      flag: true,
      task_uuid: 'task-1',
    },
    global: {
      mocks: {
        $t: (key: string) => key,
        $te: () => true,
      },
      stubs,
    },
  })
}

describe('FileSendInfo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getInfo.mockResolvedValue({
      data: {
        uuid: 'task-1',
        group: { id: 1, name: 'cluster-a' },
        file_list: [],
        node_progress: [],
      },
    })
    mocks.openStream.mockResolvedValue({ ok: false, body: null })
    mocks.retryFailed.mockResolvedValue({ data: { status: 1 } })
  })

  it('loads immediately when an opened detail panel is mounted', async () => {
    const wrapper = mountInfo()
    await flushPromises()

    expect(mocks.getInfo).toHaveBeenCalledWith('task-1')
    expect(mocks.openStream).toHaveBeenCalledWith('task-1', expect.any(AbortSignal))
    expect(wrapper.text()).toContain('cluster-a')
  })

  it('treats legacy V1 Failure and Offline statuses as retryable node failures', async () => {
    mocks.getInfo.mockResolvedValue({
      data: {
        group: { id: 1, name: 'cluster-a' },
        file_list: [],
        node_progress: [
          { node_uuid: 'node-1', node_name: 'node-1', status: 'Failure' },
          { node_uuid: 'node-2', node_name: 'node-2', status: 'Offline' },
        ],
      },
    })
    const wrapper = mountInfo()
    await flushPromises()

    expect((wrapper.vm as any).hasFailedNodes).toBe(true)
    expect((wrapper.vm as any).normalizeNodeStatus('Failure')).toBe('failure')
    expect((wrapper.vm as any).normalizeNodeStatus('Offline')).toBe('offline')
    expect(wrapper.find('.progress-actions').exists()).toBe(true)
  })

  it('uses the task retry API when retrying failed nodes from the detail panel', async () => {
    mocks.getInfo.mockResolvedValue({
      data: {
        group: { id: 1, name: 'cluster-a' },
        file_list: [],
        node_progress: [
          { node_uuid: 'node-1', node_name: 'node-1', status: 'failure' },
        ],
      },
    })
    const wrapper = mountInfo()
    await flushPromises()

    await (wrapper.vm as any).retryFailedNodes()

    expect(mocks.retryFailed).toHaveBeenCalledWith('task-1')
    expect(mocks.getInfo).toHaveBeenCalledTimes(2)
  })

  it('ignores malformed SSE payloads and accepts a subsequent valid progress event', async () => {
    const wrapper = mountInfo()
    await flushPromises()

    ;(wrapper.vm as any).handleProgressEvent('event: progress\ndata: {broken')
    expect((wrapper.vm as any).nodeProgress).toEqual([])

    ;(wrapper.vm as any).handleProgressEvent(
      'event: progress\ndata: [{"node_uuid":"node-1","node_name":"worker","status":"success","downloaded_files":2,"total_files":2}]',
    )
    expect((wrapper.vm as any).nodeProgress).toHaveLength(1)
    expect((wrapper.vm as any).nodeProgressPercent((wrapper.vm as any).nodeProgress[0])).toBe(100)
  })

  it('shows a recoverable error state when loading the task detail fails', async () => {
    mocks.getInfo.mockRejectedValue(new Error('detail unavailable'))
    const wrapper = mountInfo()
    await flushPromises()

    expect(wrapper.find('.detail-error').exists()).toBe(true)
    expect(wrapper.find('.detail-error').text().length).toBeGreaterThan(0)
  })

  it('aborts the previous stream and ignores stale detail responses after a task switch', async () => {
    let resolveFirstDetail: (() => void) | undefined
    let firstSignal: AbortSignal | undefined
    mocks.getInfo
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveFirstDetail = () => resolve({
          data: {
            group: { id: 1, name: 'cluster-stale' },
            file_list: [],
            node_progress: [],
          },
        })
      }))
      .mockResolvedValueOnce({
        data: {
          group: { id: 2, name: 'cluster-new' },
          file_list: [],
          node_progress: [],
        },
      })
    mocks.openStream
      .mockImplementationOnce((_uuid: string, signal: AbortSignal) => {
        firstSignal = signal
        return new Promise(() => undefined)
      })
      .mockResolvedValueOnce({ ok: false, body: null })

    const wrapper = mountInfo()
    await Promise.resolve()
    await wrapper.setProps({ task_uuid: 'task-2' })
    await flushPromises()

    expect(firstSignal?.aborted).toBe(true)
    expect(wrapper.text()).toContain('cluster-new')

    resolveFirstDetail?.()
    await flushPromises()

    expect(wrapper.text()).not.toContain('cluster-stale')
    expect(wrapper.text()).toContain('cluster-new')
  })
})
