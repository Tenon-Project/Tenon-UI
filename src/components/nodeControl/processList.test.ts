import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const apiMocks = vi.hoisted(() => ({
  getNodeProcessesApi: vi.fn(),
  killNodeProcessApi: vi.fn(),
}))

vi.mock('@/shared/api/node_manager', () => ({
  getNodeProcessesApi: apiMocks.getNodeProcessesApi,
  killNodeProcessApi: apiMocks.killNodeProcessApi,
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

vi.mock('@/scripts/utils/dialogs', () => ({
  default: { confirm: vi.fn(() => Promise.resolve(true)) },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showError: vi.fn() },
}))

vi.mock('@/modules/nodes/node-control/composables/usePanelRefresh', () => ({
  usePanelRefresh: () => ({ markRefreshed: vi.fn() }),
}))

vi.mock('@/shared/polling/PollingClient', () => ({
  PollingClient: class {
    start(): void {}

    stop(): void {}
  },
}))

import ProcessList from '@/components/nodeControl/processList.vue'

const PROCESS_ROW = {
  pid: 4321,
  name: 'python3',
  status: 'running',
  username: 'worker',
  cpu_percent: 12.5,
  memory_usage: 3.0,
  swap_usage: 2048,
}

const stubs = {
  NodeOfflineOverlay: { props: ['flag'], template: '<div />' },
  'v-sheet': { template: '<div><slot /></div>' },
  'v-text-field': {
    props: ['modelValue', 'label'],
    emits: ['update:modelValue'],
    template: '<input />',
  },
  'v-data-table-virtual': {
    props: ['items', 'headers', 'search', 'loading', 'height'],
    template: `
      <div>
        <div v-for="item in items" :key="item.pid" data-row-name>
          {{ item.name }}
          <slot name="item.actions" :item="item" />
        </div>
        <slot name="loading" />
      </div>
    `,
  },
  'v-chip': { template: '<span><slot /></span>' },
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-skeleton-loader': { template: '<div />' },
}

describe('processList', () => {
  beforeEach(() => {
    apiMocks.getNodeProcessesApi.mockReset()
    apiMocks.getNodeProcessesApi.mockResolvedValue({ data: { process_list: [PROCESS_ROW] } })
    apiMocks.killNodeProcessApi.mockReset()
    apiMocks.killNodeProcessApi.mockResolvedValue({ data: { ok: true } })
  })

  it('loads the snapshot immediately and forces a fresh fetch after killing a process', async () => {
    const wrapper = mount(ProcessList, {
      props: { node_uuid: 'node-1', online: true },
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })
    await flushPromises()

    // 挂载后立即拉取首帧，不等 PollingClient 的首个 5 秒间隔。
    expect(apiMocks.getNodeProcessesApi).toHaveBeenCalledTimes(1)
    expect(apiMocks.getNodeProcessesApi.mock.calls[0][0]).toBe('node-1')
    expect(apiMocks.getNodeProcessesApi.mock.calls[0][1]).toEqual({})

    const killButton = wrapper.findAll('button')
      .find(button => button.text() === 'node.control.process.kill')
    expect(killButton).toBeTruthy()
    await killButton!.trigger('click')
    await flushPromises()

    expect(apiMocks.killNodeProcessApi).toHaveBeenCalledWith('node-1', { pid: 4321, tree_mode: false })
    expect(apiMocks.getNodeProcessesApi).toHaveBeenLastCalledWith('node-1', { fresh: true }, undefined)
  })

  it('ignores stale responses that arrive after a newer node request', async () => {
    let resolveFirst!: (value: { data: { process_list: typeof PROCESS_ROW[] } }) => void
    const firstResponse = new Promise<{ data: { process_list: typeof PROCESS_ROW[] } }>(resolve => {
      resolveFirst = resolve
    })
    const newNodeRow = { ...PROCESS_ROW, pid: 9999, name: 'new-node-proc' }
    apiMocks.getNodeProcessesApi.mockReset()
    apiMocks.getNodeProcessesApi
      .mockReturnValueOnce(firstResponse)
      .mockResolvedValueOnce({ data: { process_list: [newNodeRow] } })

    const wrapper = mount(ProcessList, {
      props: { node_uuid: 'node-1', online: true },
      global: {
        stubs,
        mocks: { $t: (key: string) => key },
      },
    })

    await wrapper.setProps({ node_uuid: 'node-2' })
    await flushPromises()
    expect(wrapper.text()).toContain('new-node-proc')

    // 旧节点的在途响应晚到，不得覆盖新节点的进程列表。
    resolveFirst({ data: { process_list: [PROCESS_ROW] } })
    await flushPromises()
    expect(wrapper.text()).toContain('new-node-proc')
    expect(wrapper.text()).not.toContain('python3')
  })
})
