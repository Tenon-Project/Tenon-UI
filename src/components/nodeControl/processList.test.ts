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
import { i18n } from '@/i18n'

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
    props: ['items', 'headers', 'search', 'loading', 'height', 'noDataText'],
    template: `
      <div data-virtual-table :data-table-loading="String(loading)">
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
  'v-alert': { template: '<div data-error-alert><slot /></div>' },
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
    expect(wrapper.find('.process-table-shell').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('node.control.process.actions.pause')
    expect(wrapper.findAll('button').map((b) => b.text())).not.toContain('common.actions.refresh')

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

  it('stops the loading skeleton after a failed first fetch and shows the error text', async () => {
    apiMocks.getNodeProcessesApi.mockReset()
    apiMocks.getNodeProcessesApi.mockRejectedValueOnce({
      response: { data: { status: false, code: 'NODE_FEATURE_DISABLED', message: '节点端未开启该功能' } },
    })

    const wrapper = mount(ProcessList, {
      props: { node_uuid: 'node-1', online: true },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    // 首帧失败后骨架屏必须停止（旧逻辑「空列表=加载中」会永久转圈），并给出错误文案。
    expect(wrapper.find('[data-virtual-table]').attributes('data-table-loading')).toBe('false')
    const alert = wrapper.find('[data-error-alert]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toBe(i18n.global.t('node.control.process.loadFailed'))
  })

  it('shows a stable empty state instead of a permanent skeleton when the list loads empty', async () => {
    apiMocks.getNodeProcessesApi.mockReset()
    apiMocks.getNodeProcessesApi.mockResolvedValueOnce({ data: { process_list: [] } })

    const wrapper = mount(ProcessList, {
      props: { node_uuid: 'node-1', online: true },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    expect(wrapper.find('[data-virtual-table]').attributes('data-table-loading')).toBe('false')
    expect(wrapper.find('[data-error-alert]').exists()).toBe(false)
  })

  it('clears the error state and refetches when the node goes offline then back online', async () => {
    apiMocks.getNodeProcessesApi.mockReset()
    apiMocks.getNodeProcessesApi
      .mockRejectedValueOnce({ response: { data: { status: false, code: 'NODE_FEATURE_DISABLED', message: '节点端未开启该功能' } } })
      .mockResolvedValueOnce({ data: { process_list: [PROCESS_ROW] } })

    const wrapper = mount(ProcessList, {
      props: { node_uuid: 'node-1', online: true },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()
    expect(wrapper.find('[data-error-alert]').exists()).toBe(true)

    await wrapper.setProps({ online: false })
    await wrapper.setProps({ online: true })
    await flushPromises()

    expect(apiMocks.getNodeProcessesApi).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-error-alert]').exists()).toBe(false)
    expect(wrapper.text()).toContain('python3')
    expect(wrapper.find('[data-virtual-table]').attributes('data-table-loading')).toBe('false')
  })
})
