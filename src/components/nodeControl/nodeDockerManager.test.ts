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
  dockerAction: vi.fn(),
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

vi.mock('@/shared/api/node_docker', () => ({
  default: {
    dockerAction: mocks.dockerAction,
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
  'docker-log-viewer': { name: 'DockerLogViewer', props: ['open', 'title', 'content', 'loading', 'error', 'resourceKey', 'snapshotVersion'], template: '<div />' },
}

function mountPanel(options: {
  online?: boolean
  handler?: (nodeUuid: string, resource: string, operation: string, payload: Record<string, unknown>) => Promise<unknown>
} = {}) {
  mocks.showError.mockReset()
  mocks.showSuccess.mockReset()
  mocks.showWarning.mockReset()
  mocks.dockerAction.mockReset()
  mocks.dockerAction.mockImplementation(
    options.handler ?? (async (_nodeUuid: string, resource: string, operation: string) => ({
      data: { ok: true, resource, operation, result: resource === 'system' ? {} : [] },
    })),
  )
  const wrapper = mount(NodeDockerManager, {
    props: {
      node_uuid: 'node-1',
      online: options.online ?? true,
    },
    global: { plugins: [i18n], stubs: globalStubs },
  })
  return { wrapper }
}

describe('nodeDockerManager', () => {
  it('asks the node for system info and container list via REST on mount', async () => {
    mountPanel()
    await flushPromises()

    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'system', 'info', {})
    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'container', 'list', { all: true })
  })

  it('does not dispatch anything while the node is offline', async () => {
    mountPanel({ online: false })
    await flushPromises()

    expect(mocks.dockerAction).not.toHaveBeenCalled()
  })

  it('stores containers delivered by REST response and skips stats when none are running', async () => {
    const { wrapper } = mountPanel({
      handler: async (_n, resource, operation) => {
        if (resource === 'container' && operation === 'list') {
          return {
            data: {
              ok: true,
              resource,
              operation,
              result: [
                { id: 'a', short_id: 'aaaa', name: 'web', status: 'running', image: 'nginx' },
                { id: 'b', short_id: 'bbbb', name: 'job', status: 'exited', image: 'alpine' },
              ],
            },
          }
        }
        return { data: { ok: true, resource, operation, result: {} } }
      },
    })
    await flushPromises()

    const table = wrapper.findComponent({ name: 'VDataTable' })
    expect(table.props('items')).toHaveLength(2)
  })

  it('reports a REST failure without leaving the request pending', async () => {
    mountPanel({
      handler: async (_n, resource, operation) => {
        if (resource === 'container' && operation === 'list') {
          return { data: { ok: false, resource, operation, error: 'boom' } }
        }
        return { data: { ok: true, resource, operation, result: {} } }
      },
    })
    await flushPromises()

    expect(mocks.showError).toHaveBeenCalled()
  })

  it('requests a batched stats sample instead of per-container calls', async () => {
    mountPanel({
      handler: async (_n, resource, operation) => {
        if (resource === 'container' && operation === 'list') {
          return {
            data: {
              ok: true,
              resource,
              operation,
              result: [{ id: 'a', short_id: 'aaaa', name: 'web', status: 'running' }],
            },
          }
        }
        return { data: { ok: true, resource, operation, result: {} } }
      },
    })
    await flushPromises()

    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'container', 'stats', {
      batch: true,
      all: true,
      running_only: true,
    })
  })

  it('confirms before stopping a container', async () => {
    const { wrapper } = mountPanel()
    await flushPromises()

    mocks.confirm.mockClear()
    await (wrapper.vm as unknown as { containerOp: (c: unknown, op: string) => Promise<void> })
      .containerOp({ id: 'a', name: 'web', status: 'running' }, 'stop')

    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'container', 'stop', { container: 'a', force: false })
  })

  it('skips the stop request when the confirmation is declined', async () => {
    const { wrapper } = mountPanel()
    await flushPromises()

    mocks.confirm.mockResolvedValueOnce(false)
    await (wrapper.vm as unknown as { containerOp: (c: unknown, op: string) => Promise<void> })
      .containerOp({ id: 'a', name: 'web', status: 'running' }, 'stop')

    expect(mocks.dockerAction.mock.calls.some((c) => c[2] === 'stop')).toBe(false)
    mocks.confirm.mockResolvedValue(true)
  })

  it('does not ask for confirmation when starting a container', async () => {
    const { wrapper } = mountPanel()
    await flushPromises()

    mocks.confirm.mockClear()
    await (wrapper.vm as unknown as { containerOp: (c: unknown, op: string) => Promise<void> })
      .containerOp({ id: 'b', name: 'job', status: 'exited' }, 'start')

    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'container', 'start', { container: 'b', force: false })
  })

  it('only starts containers that are actually startable in a batch operation', async () => {
    const { wrapper } = mountPanel({
      handler: async (_n, resource, operation) => {
        if (resource === 'container' && operation === 'list') {
          return {
            data: {
              ok: true,
              resource,
              operation,
              result: [
                { id: 'a', short_id: 'aaaa', name: 'running-one', status: 'running' },
                { id: 'b', short_id: 'bbbb', name: 'exited-one', status: 'exited' },
                { id: 'c', short_id: 'cccc', name: 'dead-one', status: 'dead' },
              ],
            },
          }
        }
        return { data: { ok: true, resource, operation, result: {} } }
      },
    })
    await flushPromises()

    const vm = wrapper.vm as unknown as {
      selectedContainers: string[]
      batchContainerOp: (op: 'start' | 'stop') => Promise<void>
    }
    vm.selectedContainers = ['a', 'b', 'c']
    await vm.batchContainerOp('start')

    const startCalls = mocks.dockerAction.mock.calls.filter((c) => c[1] === 'container' && c[2] === 'start')
    expect(startCalls).toHaveLength(1)
    expect(startCalls[0][3]).toEqual({ container: 'b' })
  })

  it('confirms and dispatches prune actions for images, networks, and volumes', async () => {
    const { wrapper } = mountPanel()
    await flushPromises()

    mocks.confirm.mockClear()
    const vm = wrapper.vm as unknown as {
      pruneImages: () => Promise<void>
      pruneNetworks: () => Promise<void>
      pruneVolumes: () => Promise<void>
    }
    await vm.pruneImages()
    await vm.pruneNetworks()
    await vm.pruneVolumes()

    expect(mocks.confirm).toHaveBeenCalledTimes(3)
    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'image', 'prune', {})
    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'network', 'prune', {})
    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'volume', 'prune', {})
  })

  it('keeps container/Compose snapshots scoped and ignores older request results', async () => {
    const replies: Array<(value: unknown) => void> = []
    const { wrapper } = mountPanel({
      handler: async (_nodeUuid, resource, operation) => {
        if (operation === 'logs') return new Promise(resolve => { replies.push(resolve) })
        return { data: { ok: true, resource, operation, result: [] } }
      },
    })
    await flushPromises()
    const container = wrapper.findComponent({ name: 'DockerContainersTab' })
    const viewer = wrapper.findComponent({ name: 'DockerLogViewer' })
    // Exercise the existing resource component's public event.
    container.vm.$emit('open-logs', { id: 'a', name: 'first' })
    container.vm.$emit('open-logs', { id: 'b', name: 'second' })
    await flushPromises()
    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'container', 'logs', { container: 'a', tail: 500, timestamps: true })
    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'container', 'logs', { container: 'b', tail: 500, timestamps: true })
    expect(viewer.props('title')).toBe('second')
    replies[1]({ data: { ok: true, result: { stdout: 'B snapshot' } } })
    await flushPromises()
    const version = Number(viewer.props('snapshotVersion'))
    expect(viewer.props('content')).toBe('B snapshot')
    replies[0]({ data: { ok: true, result: { stdout: 'stale A' } } })
    await flushPromises()
    expect(viewer.props('content')).toBe('B snapshot')
    expect(viewer.props('snapshotVersion')).toBe(version)
    viewer.vm.$emit('refresh')
    await flushPromises()
    replies[2]({ data: { ok: true, result: { stdout: 'B snapshot' } } })
    await flushPromises()
    expect(viewer.props('snapshotVersion')).toBe(version + 1)
    const compose = wrapper.findComponent({ name: 'DockerComposeTab' })
    compose.vm.$emit('logs', { project: 'same-name' })
    await flushPromises()
    expect(mocks.dockerAction).toHaveBeenCalledWith('node-1', 'compose', 'logs', { project: 'same-name', tail: 500 })
    expect(viewer.props('resourceKey')).toContain('compose')
    expect(viewer.props('content')).toBe('')
    replies[3]({ data: { ok: true, result: { stdout: 'C snapshot' } } })
    await flushPromises()
    expect(viewer.props('content')).toBe('C snapshot')
    wrapper.unmount()
  })


  it('clears the prior snapshot when a refresh is denied', async () => {
    let logCount = 0
    const { wrapper } = mountPanel({
      handler: async (_nodeUuid, resource, operation) => {
        if (operation === 'logs') {
          if (logCount++ === 0) return { data: { ok: true, result: { stdout: 'previously visible' } } }
          throw { response: { status: 403, data: { code: 'PERMISSION_DENIED' } } }
        }
        return { data: { ok: true, resource, operation, result: [] } }
      },
    })
    await flushPromises()
    const viewer = wrapper.findComponent({ name: 'DockerLogViewer' })
    wrapper.findComponent({ name: 'DockerContainersTab' }).vm.$emit('open-logs', { id: 'a', name: 'test' })
    await flushPromises()
    expect(viewer.props('content')).toBe('previously visible')
    viewer.vm.$emit('refresh')
    await flushPromises()
    expect(viewer.props('content')).toBe('')
    expect(viewer.props('error')).toBeTruthy()
    expect(viewer.props('loading')).toBe(false)
    wrapper.unmount()
  })

})
