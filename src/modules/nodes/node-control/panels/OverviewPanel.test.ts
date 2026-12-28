/**
 * OverviewPanel 测试。
 *
 * 状态页顶部的安装状态卡片：权限门控、最近一次未成功安装任务的识别、
 * 失败与恢复、重试联动、换节点竞态，以及缓存面板重新激活时的刷新。
 */
import { flushPromises, mount } from '@vue/test-utils'
import type { ComponentPublicInstance } from 'vue'
import { defineComponent, nextTick, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'

const apiMocks = vi.hoisted(() => ({
  listTasksApi: vi.fn(),
  getTaskApi: vi.fn(),
  startApi: vi.fn(),
  cancelApi: vi.fn(),
}))

class MockNodeInstallTaskStreamClient {
  static instances: MockNodeInstallTaskStreamClient[] = []
  private handler: ((event: Record<string, unknown>) => void) | null = null
  connect = vi.fn(async () => {})
  close = vi.fn()

  constructor(public readonly options: {
    onStatus?: (status: string) => void
    onError?: (error: Error) => void
  }) {
    MockNodeInstallTaskStreamClient.instances.push(this)
  }

  onEvent(handler: (event: Record<string, unknown>) => void): void {
    this.handler = handler
  }

  emit(event: Record<string, unknown>): void {
    this.handler?.(event)
  }
}

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

vi.mock('@/shared/api/node_install', () => ({
  listNodeInstallTasksApi: (...args: unknown[]) => apiMocks.listTasksApi(...args),
  getNodeInstallTaskApi: (...args: unknown[]) => apiMocks.getTaskApi(...args),
  startNodeInstallApi: (...args: unknown[]) => apiMocks.startApi(...args),
  cancelNodeInstallApi: (...args: unknown[]) => apiMocks.cancelApi(...args),
}))

vi.mock('@/shared/realtime/nodeInstallTaskStream', () => ({
  createNodeInstallTaskStreamClient: (options: {
    onStatus?: (status: string) => void
    onError?: (error: Error) => void
  }) => new MockNodeInstallTaskStreamClient(options),
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: vi.fn(async () => null),
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: { confirm: vi.fn() },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showError: vi.fn(), showSuccess: vi.fn() },
}))

vi.mock('@/components/nodeControl/nodeStatus.vue', () => ({
  default: { name: 'NodeStatus', template: '<div data-testid="stub-node-status" />' },
}))
vi.mock('@/components/nodeControl/nodeWatch.vue', () => ({
  default: { name: 'NodeWatch', template: '<div data-testid="stub-node-watch" />' },
}))
vi.mock('@/components/nodeControl/nodeInfo.vue', () => ({
  default: { name: 'NodeInfo', template: '<div data-testid="stub-node-info" />' },
}))
vi.mock('@/components/nodeControl/diskPartitionList.vue', () => ({
  default: { name: 'DiskPartitionList', template: '<div data-testid="stub-disk-partitions" />' },
}))
vi.mock('@/components/nodeControl/nodeSystemOperations.vue', () => ({
  default: { name: 'NodeSystemOperations', template: '<div data-testid="stub-system-operations" />' },
}))

import type { VueWrapper } from '@vue/test-utils'
import InstallProgressPanel from '@/components/nodeControl/InstallProgressPanel.vue'
import OverviewPanel from '@/modules/nodes/node-control/panels/OverviewPanel.vue'

type OverviewPanelWrapper = VueWrapper<InstanceType<typeof OverviewPanel>>

const NODE_UUID = 'fc2bd0c4-b444-422e-9753-42a5bd2fc28b'
/** 同一节点在地址栏里的另一种写法：不带连字符。 */
const COMPACT_NODE_UUID = 'fc2bd0c4b444422e975342a5bd2fc28b'

type TaskFixture = Record<string, unknown> & { task_id: string }

function buildTask(overrides: Partial<TaskFixture> = {}): TaskFixture {
  return {
    task_id: 'task-failed',
    node_uuid: NODE_UUID,
    node_name: 'GPU Server',
    action: 1,
    status: 4,
    target_host: '192.168.100.10',
    error_message: 'Worker 缺少 paramiko',
    logs: [{ sequence: 1, step: 'queued', level: 'info', message: '安装任务已创建' }],
    ...overrides,
  }
}

const vuetify = createVuetify()

function mountPanel(props: Record<string, unknown> = {}): OverviewPanelWrapper {
  return mount(OverviewPanel, {
    props: { nodeUuid: NODE_UUID, canInstall: true, ...props },
    global: { plugins: [vuetify], mocks: { $t: (key: string) => key } },
  })
}

const statusChipText = (wrapper: VueWrapper<ComponentPublicInstance>): string => (
  wrapper.find('[data-testid="overview-install-status"]').text()
)

/** 工作区用 KeepAlive 缓存状态页：active 切换模拟进出状态页。 */
const KeepAliveHost = defineComponent({
  components: { OverviewPanel },
  props: { nodeUuid: { type: String, default: '' }, canInstall: { type: Boolean, default: false } },
  setup() {
    return { active: ref(true) }
  },
  template: `
    <keep-alive>
      <overview-panel v-if="active" :node-uuid="nodeUuid" :can-install="canInstall" />
      <div v-else data-testid="other-panel" />
    </keep-alive>`,
})

describe('OverviewPanel install status', () => {
  beforeEach(() => {
    MockNodeInstallTaskStreamClient.instances = []
    vi.clearAllMocks()
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [buildTask()] } })
    // 重试生成的新任务正在执行；状态标签以任务详情回报的真实状态为准。
    apiMocks.getTaskApi.mockImplementation(async (_nodeUuid: string, taskId: string) => ({
      data: buildTask(taskId === 'task-retry' ? { task_id: taskId, status: 2, error_message: '' } : { task_id: taskId }),
    }))
  })

  it('does not request or render install status without install permission', async () => {
    const wrapper = mountPanel({ canInstall: false })
    await flushPromises()

    expect(apiMocks.listTasksApi).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="overview-install-error"]').exists()).toBe(false)
  })

  it('shows the latest unfinished install with its status, reason and retry entry', async () => {
    const wrapper = mountPanel({ baseInfo: { node_uuid: NODE_UUID, node_name: 'GPU Server' } })
    await flushPromises()

    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(1)
    expect(apiMocks.listTasksApi).toHaveBeenCalledWith(NODE_UUID, { page: 1, pageSize: 1 })
    const card = wrapper.find('[data-testid="overview-install-card"]')
    expect(card.exists()).toBe(true)
    expect(card.text()).toContain('node.control.install.wizard.steps.progress')
    expect(statusChipText(wrapper)).toBe('node.control.install.status.failed')
    expect(card.text()).toContain('Worker 缺少 paramiko')
    expect(card.text()).toContain('retryWithNewCredential')
  })

  it('matches a dashless link against the standard uuid spelling the API returns', async () => {
    const wrapper = mountPanel({ nodeUuid: COMPACT_NODE_UUID })
    await flushPromises()

    expect(apiMocks.listTasksApi).toHaveBeenCalledWith(COMPACT_NODE_UUID, { page: 1, pageSize: 1 })
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(true)
  })

  it('hides the card once the latest install succeeded or was an uninstall', async () => {
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [buildTask({ status: 3 })] } })
    let wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
    wrapper.unmount()

    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [buildTask({ task_id: 'task-uninstall', action: 3, status: 4 })] } })
    wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
    wrapper.unmount()

    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })
    wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="overview-install-error"]').exists()).toBe(false)
  })

  it.each([4, 5])('does not show a historical failed or canceled install (status %s) on an online node', async (status) => {
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [buildTask({ status })] } })
    apiMocks.getTaskApi.mockResolvedValue({ data: buildTask({ status }) })
    const wrapper = mountPanel({ connected: true, online: true, baseInfo: { node_uuid: NODE_UUID } })
    await flushPromises()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="stub-node-status"]').exists()).toBe(true)
    expect(apiMocks.cancelApi).not.toHaveBeenCalled()
    expect(apiMocks.startApi).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('clears the old failure when a manually recovered node comes online', async () => {
    const wrapper = mountPanel({ connected: true, online: false })
    await flushPromises()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(true)
    await wrapper.setProps({ online: true })
    await flushPromises()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
    expect(apiMocks.cancelApi).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([1, 2, 6, 7])('keeps a real active install (status %s) visible even if the node is online', async (status) => {
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [buildTask({ status })] } })
    apiMocks.getTaskApi.mockResolvedValue({ data: buildTask({ status }) })
    const wrapper = mountPanel({ online: true })
    await flushPromises()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('clears a completed active install immediately without reopening the page', async () => {
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [buildTask({ status: 2 })] } })
    apiMocks.getTaskApi.mockResolvedValue({ data: buildTask({ status: 2 }) })
    const wrapper = mountPanel({ online: true })
    await flushPromises()
    wrapper.findComponent(InstallProgressPanel).vm.$emit('status-change', 'success')
    await flushPromises()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('ignores a task that belongs to another node', async () => {
    apiMocks.listTasksApi.mockResolvedValue({
      data: { list: [buildTask({ node_uuid: '11111111-2222-3333-4444-555555555555' })] },
    })
    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
  })

  it('reports a failed load and recovers when the user retries', async () => {
    apiMocks.listTasksApi.mockRejectedValueOnce(new Error('network down'))
    const wrapper = mountPanel()
    await flushPromises()

    const alert = wrapper.find('[data-testid="overview-install-error"]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('node.control.install.messages.loadFailed')
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)

    await alert.find('button').trigger('click')
    await flushPromises()

    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="overview-install-error"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(true)
  })

  it('follows a retried install to its new task and reflects its live status', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(apiMocks.getTaskApi).toHaveBeenLastCalledWith(NODE_UUID, 'task-failed')

    const progress = wrapper.findComponent(InstallProgressPanel)
    progress.vm.$emit('task-change', 'task-retry')
    progress.vm.$emit('status-change', 'running')
    await flushPromises()

    expect(apiMocks.getTaskApi).toHaveBeenLastCalledWith(NODE_UUID, 'task-retry')
    expect(statusChipText(wrapper)).toBe('node.control.install.status.running')
  })

  it('drops a late response that belongs to a previously selected node', async () => {
    let resolveFirst!: (value: unknown) => void
    apiMocks.listTasksApi.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve }))
    const wrapper = mountPanel()
    await flushPromises()
    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(1)

    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })
    await wrapper.setProps({ nodeUuid: '11111111-2222-3333-4444-555555555555' })
    await flushPromises()
    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(2)

    // 旧节点的响应迟到：不得把旧节点的安装卡片画到新节点上。
    resolveFirst({ data: { list: [buildTask()] } })
    await flushPromises()

    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="overview-install-error"]').exists()).toBe(false)
  })

  it('clears the install card when install permission is withdrawn', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(true)

    await wrapper.setProps({ canInstall: false })
    await flushPromises()

    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(false)
  })

  it('reloads the install task each time the cached panel is re-activated', async () => {
    const wrapper = mount(KeepAliveHost, {
      props: { nodeUuid: NODE_UUID, canInstall: true },
      global: { plugins: [vuetify], mocks: { $t: (key: string) => key } },
    })
    const detailReads = (): string[] => apiMocks.getTaskApi.mock.calls.map(([, taskId]) => taskId)
    await flushPromises()
    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(1)
    expect(detailReads()).toEqual(['task-failed'])
    expect(statusChipText(wrapper)).toBe('node.control.install.status.failed')

    // 切走再切回而任务没变：进度面板同样重读详情，停用期间错过的事件不会让状态停在旧值。
    wrapper.vm.active = false
    await nextTick()
    expect(wrapper.find('[data-testid="other-panel"]').exists()).toBe(true)
    wrapper.vm.active = true
    await nextTick()
    await flushPromises()
    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(2)
    expect(detailReads()).toEqual(['task-failed', 'task-failed'])

    // 在其他功能域里发起了重试：切回状态页时读取到新任务，已显示的卡片保留到新结果到达。
    let resolveReload!: (value: unknown) => void
    apiMocks.listTasksApi.mockImplementationOnce(() => new Promise((resolve) => { resolveReload = resolve }))
    wrapper.vm.active = false
    await nextTick()
    wrapper.vm.active = true
    await nextTick()
    await flushPromises()
    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(3)
    expect(wrapper.find('[data-testid="overview-install-card"]').exists()).toBe(true)

    resolveReload({ data: { list: [buildTask({ task_id: 'task-retry', status: 2, error_message: '' })] } })
    await flushPromises()
    expect(detailReads()).toEqual(['task-failed', 'task-failed', 'task-retry'])
    expect(statusChipText(wrapper)).toBe('node.control.install.status.running')
  })

  it('suspends the live subscription while cached and resumes it when re-activated', async () => {
    const running = { task_id: 'task-running', status: 2, error_message: '' }
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [buildTask(running)] } })
    apiMocks.getTaskApi.mockResolvedValue({ data: buildTask(running) })
    const wrapper = mount(KeepAliveHost, {
      props: { nodeUuid: NODE_UUID, canInstall: true },
      global: { plugins: [vuetify], mocks: { $t: (key: string) => key } },
    })
    await flushPromises()
    expect(MockNodeInstallTaskStreamClient.instances).toHaveLength(1)
    const first = MockNodeInstallTaskStreamClient.instances[0]
    expect(first.connect).toHaveBeenCalledTimes(1)
    expect(first.close).not.toHaveBeenCalled()

    // 切到别的功能域：实时订阅挂起，不在后台继续接收。
    wrapper.vm.active = false
    await nextTick()
    expect(first.close).toHaveBeenCalledTimes(1)

    // 切回状态页：重新读取任务后恢复订阅。
    wrapper.vm.active = true
    await nextTick()
    await flushPromises()
    expect(MockNodeInstallTaskStreamClient.instances).toHaveLength(2)
    expect(MockNodeInstallTaskStreamClient.instances[1].connect).toHaveBeenCalledTimes(1)
  })

  it('shows the fallback notice only before the overview arrives, not for a node that has never reported', async () => {
    let wrapper = mountPanel({ connected: false })
    await flushPromises()
    expect(wrapper.find('[data-testid="node-offline-state"]').exists()).toBe(false)
    wrapper.unmount()

    // 概览还没读回且节点不在线：给出离线提示，避免整页空白。
    wrapper = mountPanel({ connected: true })
    await flushPromises()
    expect(wrapper.find('[data-testid="node-offline-state"]').exists()).toBe(true)
    wrapper.unmount()

    wrapper = mountPanel({ connected: true, online: true })
    await flushPromises()
    expect(wrapper.find('[data-testid="node-offline-state"]').exists()).toBe(false)
    wrapper.unmount()

    // 真实接口对从未上报的节点同样返回 base_info 对象：不盖离线遮罩，状态页给出离线占位。
    wrapper = mountPanel({
      connected: true,
      baseInfo: { node_uuid: NODE_UUID, node_name: 'GPU Server', node_system_info: null },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="node-offline-state"]').exists()).toBe(false)
    expect(wrapper.find('[data-panel-state="offline"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="stub-node-status"]').exists()).toBe(false)
  })
})
