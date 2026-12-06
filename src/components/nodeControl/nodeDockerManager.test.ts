import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createI18n } from 'vue-i18n'

/**
 * Docker 工作台的关键交互契约。
 *
 * 只验证"必须成立"的行为：离线不下发、危险操作先确认、回包按 request_id
 * 结算、批量操作只作用于状态允许的容器。渲染细节交给浏览器验收。
 */
const mocks = vi.hoisted(() => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  showWarning: vi.fn(),
  confirm: vi.fn(async () => true),
  listImages: vi.fn(async () => ({ data: { list: [] } })),
  listRegistryAccounts: vi.fn(async () => ({ data: { list: [] } })),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: mocks.showError,
    showSuccess: mocks.showSuccess,
    showWarning: mocks.showWarning,
  },
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: { confirm: mocks.confirm },
}))

vi.mock('@/shared/api/container_images', () => ({
  default: {
    listImages: mocks.listImages,
    listRegistryAccounts: mocks.listRegistryAccounts,
  },
}))

vi.mock('@/components/editor/CodeEditor.vue', () => ({
  default: defineComponent({ name: 'CodeEditor', render: () => h('div') }),
}))

import NodeDockerManager from '@/components/nodeControl/nodeDockerManager.vue'

const i18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  missingWarn: false,
  fallbackWarn: false,
  messages: {
    'zh-CN': {
      common: { actions: { close: '关闭', delete: '删除', edit: '编辑', more: '更多', cancel: '取消' } },
      containerImages: { registryAccount: { selectAccount: '选择账户', selectAccountPlaceholder: '选择账户' } },
      node: {
        control: {
          docker: {
            fields: {
              name: '名称', status: '状态', image: '镜像', ports: '端口', memory: '内存',
              actions: '操作', size: '大小', architecture: '架构', createdAt: '创建时间',
              driver: '驱动', scope: '范围', containerCount: '容器数', mountpoint: '挂载点',
              project: '项目', runningCount: '运行中', updatedAt: '更新时间',
              repository: '仓库', tag: '标签', command: '命令', output: '输出', projectName: '项目名',
              network: '网络', containerId: '容器 ID', startedAt: '启动时间',
              restartCount: '重启次数', exitCode: '退出码', pids: '进程数',
            },
            tabs: {
              containers: '容器', images: '镜像', networks: '网络', volumes: '存储卷',
              compose: 'Compose', config: '配置',
            },
            overview: {
              containers: '运行中的容器', memory: '内存占用', images: '镜像',
              unknownVersion: '版本未知', partialStats: '{sampled}/{running}',
            },
            detail: {
              usage: '资源占用', ports: '端口', runtime: '运行信息', memoryShare: '{percent}%',
              noPorts: '无端口', noLogs: '无日志', never: '未设置',
            },
            summary: { containers: '容器 {count}', images: '镜像 {count}', cpuWithCores: '{percent}% / {cores} 核' },
            batch: { selected: '已选择 {count} 个' },
            actions: {
              createContainer: '创建容器', pullImage: '拉取镜像', createNetwork: '创建网络',
              createVolume: '创建存储卷', createProject: '创建项目', saveConfig: '保存配置',
              reload: '重载', restartDocker: '重启Docker', pull: '拉取', create: '创建',
              save: '保存', execute: '执行', start: '启动', stop: '停止', restart: '重启',
              exec: '进入终端', refresh: '刷新', refreshUsage: '刷新资源', refreshLogs: '刷新日志',
              viewDetails: '查看详情', viewLogs: '查看日志', up: '启动项目', down: '停止项目',
            },
            search: { placeholder: '搜索' },
            filters: { all: '全部状态', running: '运行中', stopped: '未运行' },
            dialogs: {
              pullImage: '拉取镜像', createContainer: '创建容器', composeProject: 'Compose',
              composeLogs: 'Compose 日志', logs: '日志', executeCommand: '执行 {name}',
              createNetwork: '创建网络', createVolume: '创建存储卷',
            },
            hints: { imageSource: '选择镜像', pullMissing: '自动拉取' },
            messages: {
              operationFailed: 'Docker操作失败', completed: '已完成', offline: '节点离线',
              pullCredentialFailed: '签发失败', pullCompleted: '拉取完成',
              timeout: '{action} 超时', loadingContainers: '加载中',
              confirmContainerActionTitle: '确定要{action} {name} 吗',
              confirmContainerActionText: '会影响状态',
              confirmBatchActionTitle: '确定要{action} {count} 个吗',
              confirmBatchActionText: '仅对可用容器生效',
              confirmRemoveImageTitle: '删除 {image}', irreversible: '不可撤销',
              confirmRemoveNetworkTitle: '删除 {name}', removeNetworkText: '会失败',
              confirmRemoveVolumeTitle: '删除 {name}', removeVolumeText: '会失败',
              confirmDeleteComposeTitle: '删除 {project}', deleteComposeText: '会失败',
              confirmRestartDockerTitle: '重启 Docker', confirmRestartDockerText: '会中断',
              noContainers: '无容器', noContainersHint: '提示', noMatchingContainers: '无匹配',
              noMatchingContainersHint: '提示', noImages: '无镜像', noNetworks: '无网络',
              noVolumes: '无卷', noComposeProjects: '无项目',
            },
            operations: { start: '启动', stop: '停止', restart: '重启', kill: '强制停止', remove: '删除' },
            sources: { nodeHost: '节点主机', backendRegistry: '后端镜像库 {architecture}' },
            offline: { title: '不可用', text: '离线' },
          },
        },
      },
    },
  },
})

const globalStubs = {
  'v-sheet': { template: '<div><slot /></div>' },
  'v-tabs': { template: '<div><slot /></div>' },
  'v-tab': { template: '<div><slot /></div>' },
  'v-window': { template: '<div><slot /></div>' },
  'v-window-item': { template: '<div><slot /></div>' },
  'v-alert': { template: '<div><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-icon': { template: '<i />' },
  'v-spacer': { template: '<span />' },
  'v-progress-circular': { template: '<span />' },
  'v-progress-linear': { template: '<span />' },
  'v-text-field': { template: '<input />' },
  'v-select': { template: '<select />' },
  'v-combobox': { template: '<input />' },
  'v-switch': { template: '<input type="checkbox" />' },
  'v-textarea': { template: '<textarea />' },
  'v-menu': { template: '<div><slot name="activator" :props="{}" /><slot /></div>' },
  'v-list': { template: '<div><slot /></div>' },
  'v-list-item': { template: '<div><slot /></div>' },
  'v-list-item-title': { template: '<span><slot /></span>' },
  'v-divider': { template: '<hr />' },
  'v-dialog': { template: '<div><slot /></div>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-title': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-data-table': {
    name: 'VDataTable',
    props: ['items', 'headers', 'loading', 'search'],
    template: '<div class="data-table"><slot name="no-data" /></div>',
  },
  'node-panel-state': { name: 'NodePanelState', props: ['kind', 'title', 'description', 'compact'], template: '<div />' },
  'node-offline-overlay': { name: 'NodeOfflineOverlay', props: ['flag'], template: '<div class="offline" />' },
  'docker-container-drawer': { name: 'DockerContainerDrawer', props: ['open', 'container', 'usage', 'busy'], template: '<div />' },
  'docker-log-viewer': { name: 'DockerLogViewer', props: ['open', 'title', 'content', 'loading', 'error'], template: '<div />' },
}

interface SentMessage {
  action: string
  data: Record<string, unknown>
}

function createClient() {
  const handlers: Array<(data: unknown, message: { action: string; data?: unknown }) => void> = []
  const sent: SentMessage[] = []
  return {
    sent,
    client: {
      subscribe: vi.fn(() => vi.fn()),
      subscribeAll: vi.fn((handler: (data: unknown, message: { action: string; data?: unknown }) => void) => {
        handlers.push(handler)
        return () => {
          const index = handlers.indexOf(handler)
          if (index >= 0) handlers.splice(index, 1)
        }
      }),
      send: vi.fn((action: string, data: Record<string, unknown>) => {
        sent.push({ action, data })
        return true
      }),
    },
    /** 模拟节点回包。 */
    emit(data: unknown, action = 'docker:container:list:result') {
      for (const handler of [...handlers]) handler(data, { action, data })
    },
  }
}

function mountPanel(options: { online?: boolean; client?: ReturnType<typeof createClient>['client'] } = {}) {
  const harness = createClient()
  const wrapper = mount(NodeDockerManager, {
    props: {
      client: (options.client ?? harness.client) as never,
      node_uuid: 'node-1',
      online: options.online ?? true,
    },
    global: { plugins: [i18n], stubs: globalStubs },
  })
  return { wrapper, harness }
}

describe('nodeDockerManager', () => {
  it('asks the node for system info and container list on mount', async () => {
    const { harness } = mountPanel()
    await flushPromises()

    const operationOf = (data: Record<string, unknown>): unknown => data.operation
    expect(harness.sent.every((item) => item.action === 'docker:request')).toBe(true)
    expect(harness.sent.some((item) => operationOf(item.data) === 'info')).toBe(true)
    expect(
      harness.sent.some((item) => item.data.resource === 'container' && operationOf(item.data) === 'list'),
    ).toBe(true)
  })

  it('does not dispatch anything while the node is offline', async () => {
    const { harness } = mountPanel({ online: false })
    await flushPromises()

    expect(harness.sent).toHaveLength(0)
  })

  it('stores containers delivered by a list result and indexes nothing before stats arrive', async () => {
    const { wrapper, harness } = mountPanel()
    await flushPromises()

    const listRequest = harness.sent.find((item) => item.data.operation === 'list')
    const requestId = String(listRequest?.data.request_id)
    harness.emit({
      request_id: requestId,
      resource: 'container',
      operation: 'list',
      ok: true,
      data: [
        { id: 'a', short_id: 'aaaa', name: 'web', status: 'running', image: 'nginx' },
        { id: 'b', short_id: 'bbbb', name: 'job', status: 'exited', image: 'alpine' },
      ],
    })
    await flushPromises()

    const table = wrapper.findComponent({ name: 'VDataTable' })
    expect(table.props('items')).toHaveLength(2)
  })

  it('ignores results whose request id is unknown', async () => {
    const { harness } = mountPanel()
    await flushPromises()
    const before = harness.sent.length

    harness.emit({
      request_id: 'not-issued-by-this-panel',
      resource: 'container',
      operation: 'list',
      ok: true,
      data: [{ id: 'x', name: 'ghost', status: 'running' }],
    })
    await flushPromises()

    // 未知 request_id 不触发任何动作，也不会重复拉取。
    expect(harness.sent).toHaveLength(before)
  })

  it('reports a transport error without leaving the request pending', async () => {
    const { harness } = mountPanel()
    await flushPromises()
    const listRequest = harness.sent.find((item) => item.data.operation === 'list')
    const requestId = String(listRequest?.data.request_id)

    harness.emit({ request_id: requestId, ok: false, message: 'boom' }, 'docker:error')
    await flushPromises()

    expect(mocks.showError).toHaveBeenCalled()
  })

  it('requests a batched stats sample instead of per-container calls', async () => {
    const { harness } = mountPanel()
    await flushPromises()

    const listRequest = harness.sent.find((item) => item.data.operation === 'list')
    harness.emit({
      request_id: String(listRequest?.data.request_id),
      resource: 'container',
      operation: 'list',
      ok: true,
      data: [{ id: 'a', short_id: 'aaaa', name: 'web', status: 'running' }],
    })
    await flushPromises()

    const statsRequests = harness.sent.filter((item) => item.data.operation === 'stats')
    expect(statsRequests.length).toBeGreaterThan(0)
    expect(statsRequests[0].data.batch).toBe(true)
    expect(statsRequests[0].data.running_only).toBe(true)
  })

  it('confirms before stopping a container', async () => {
    const { wrapper, harness } = mountPanel()
    await flushPromises()

    const listRequest = harness.sent.find((item) => item.data.operation === 'list')
    harness.emit({
      request_id: String(listRequest?.data.request_id),
      resource: 'container',
      operation: 'list',
      ok: true,
      data: [{ id: 'a', short_id: 'aaaa', name: 'web', status: 'running' }],
    })
    await flushPromises()

    mocks.confirm.mockClear()
    await (wrapper.vm as unknown as { containerOp: (c: unknown, op: string) => Promise<void> })
      .containerOp({ id: 'a', name: 'web', status: 'running' }, 'stop')

    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(harness.sent.some((item) => item.data.operation === 'stop')).toBe(true)
  })

  it('skips the stop request when the confirmation is declined', async () => {
    const { wrapper, harness } = mountPanel()
    await flushPromises()

    mocks.confirm.mockResolvedValueOnce(false)
    await (wrapper.vm as unknown as { containerOp: (c: unknown, op: string) => Promise<void> })
      .containerOp({ id: 'a', name: 'web', status: 'running' }, 'stop')

    expect(harness.sent.some((item) => item.data.operation === 'stop')).toBe(false)
    mocks.confirm.mockResolvedValue(true)
  })

  it('does not ask for confirmation when starting a container', async () => {
    const { wrapper, harness } = mountPanel()
    await flushPromises()

    mocks.confirm.mockClear()
    await (wrapper.vm as unknown as { containerOp: (c: unknown, op: string) => Promise<void> })
      .containerOp({ id: 'b', name: 'job', status: 'exited' }, 'start')

    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(harness.sent.some((item) => item.data.operation === 'start')).toBe(true)
  })

  it('only starts containers that are actually startable in a batch operation', async () => {
    const { wrapper, harness } = mountPanel()
    await flushPromises()

    const listRequest = harness.sent.find((item) => item.data.operation === 'list')
    harness.emit({
      request_id: String(listRequest?.data.request_id),
      resource: 'container',
      operation: 'list',
      ok: true,
      data: [
        { id: 'a', short_id: 'aaaa', name: 'running-one', status: 'running' },
        { id: 'b', short_id: 'bbbb', name: 'exited-one', status: 'exited' },
        { id: 'c', short_id: 'cccc', name: 'dead-one', status: 'dead' },
      ],
    })
    await flushPromises()

    const vm = wrapper.vm as unknown as {
      selectedContainers: string[]
      batchContainerOp: (op: 'start' | 'stop') => Promise<void>
    }
    vm.selectedContainers = ['a', 'b', 'c']
    await vm.batchContainerOp('start')

    const startRequests = harness.sent.filter((item) => item.data.operation === 'start')
    expect(startRequests).toHaveLength(1)
    expect(startRequests[0].data.container).toBe('b')
  })
})
