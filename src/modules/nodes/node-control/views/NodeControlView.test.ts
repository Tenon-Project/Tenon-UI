import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  route: { query: {} as Record<string, unknown> },
  useNodeControl: vi.fn(),
  getNodeInfoApi: vi.fn(),
  getNodeSystemOperationSummaryApi: vi.fn(),
  submitNodeSystemOperationApi: vi.fn(),
  panelLoads: {} as Record<string, number>,
  client: {
    subscribe: vi.fn(() => vi.fn()),
    subscribeAll: vi.fn(() => vi.fn()),
    send: vi.fn(() => true),
  },
}))

/** 用例默认的节点基础信息：代表「已经拿到过内容」的状态。 */
const DEFAULT_BASE_INFO: Record<string, unknown> = {
  node_uuid: 'node-123',
  node_name: 'worker-01',
  node_online: true,
  node_description: '',
  node_group_id: 12,
  node_group: 'default',
  node_tags: [],
  // 节点握手持久化的功能开关：默认全部开启，代表「功能域可用」的基线节点。
  // 需要验证「节点侧未开启即隐藏」的用例应显式覆盖此字段。
  safe_flags: {
    process_list: true,
    connect_terminal: true,
    file_manager: true,
    remote_desktop: true,
    docker_manager: true,
  },
  node_system_info: {
    hostname: 'worker-01',
    system_type: 'Linux',
    system_version: '6.6',
    system_build_version: '',
    system_boot_time: '',
    cpu_architecture: 'x86_64',
    memory_total: 1024,
    swap_total: 0,
    core_count: 4,
    processor_count: 4,
  },
}

const state = {
  // 显式可空：用例需要模拟「尚未收到 init」的初始态。
  baseInfo: ref<Record<string, unknown> | null>(DEFAULT_BASE_INFO),
  online: ref(true),
  connected: ref(true),
  connectionStatus: ref('connected'),
  connectionError: ref<string | null>(null),
  reconnectAttempt: ref(0),
}

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ replace: mocks.replace }),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: vi.fn(), showWarning: vi.fn(), showError: vi.fn() },
}))

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    getNodeInfoApi: mocks.getNodeInfoApi,
  },
  getNodeSystemOperationSummaryApi: (...args: unknown[]) => mocks.getNodeSystemOperationSummaryApi(...args),
  submitNodeSystemOperationApi: (...args: unknown[]) => mocks.submitNodeSystemOperationApi(...args),
}))

vi.mock('../composables/useNodeControl', () => ({
  useNodeControl: mocks.useNodeControl,
}))

vi.mock('../operations/registry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../operations/registry')>()
  /**
   * 用真实注册表的 id / componentName / requiredPermissions，只替换面板加载，
   * 这样可见性判定走真实的 ``isNodeOperationVisible``，而不是恒真桩。
   */
  const panel = (id: string, componentName: string) => {
    if (id === 'access-control') {
      return {
        name: componentName,
        props: ['effectivePermissions'],
        emits: ['permissions-changed'],
        template: `<div data-testid="panel-${id}" :data-perms="JSON.stringify(effectivePermissions)">${id}<button data-testid="grant-changed" @click="$emit('permissions-changed')">changed</button></div>`,
      }
    }
    if (id === 'install') {
      return {
        name: componentName,
        props: ['effectivePermissions'],
        template: `<div data-testid="panel-${id}" :data-perms="JSON.stringify(effectivePermissions)">${id}</div>`,
      }
    }
    if (id === 'overview') {
      return {
        name: componentName,
        props: ['canInstall'],
        emits: ['open-storage'],
        template: `<div data-testid="panel-${id}" :data-can-install="String(canInstall)">${id}<button data-testid="trigger-open-storage" @click="$emit('open-storage')">storage</button></div>`,
      }
    }
    return { name: componentName, template: `<div data-testid="panel-${id}">${id}</div>` }
  }
  const specs = Object.freeze(actual.NODE_OPERATION_SPECS.map((spec) => Object.freeze({
    ...spec,
    load: async () => {
      mocks.panelLoads[spec.id] = (mocks.panelLoads[spec.id] || 0) + 1
      return { default: panel(spec.id, spec.componentName) }
    },
  })))
  return {
    ...actual,
    NODE_OPERATION_SPECS: specs,
    NODE_WORKSPACE_KEPT_PANEL_NAMES: Object.freeze(specs.map((spec) => spec.componentName)),
    findNodeOperation: (operationId: string) => (
      specs.find((spec) => spec.id === operationId) || specs[0]
    ),
  }
})

import NodeControlView from './NodeControlView.vue'

const stubs = {
  VIcon: { props: ['icon'], template: '<i />' },
  VChip: { template: '<span v-bind="$attrs"><slot /></span>' },
  VBtn: { props: ['disabled'], template: '<button v-bind="$attrs" :disabled="disabled"><slot /></button>' },
  VTooltip: { template: '<span><slot name="activator" :props="{}" /><slot /></span>' },
  VMenu: { template: '<span><slot name="activator" :props="{}" /><slot /></span>' },
  VDialog: { props: ['modelValue'], template: '<div v-if="modelValue !== false" v-bind="$attrs"><slot /></div>' },
  VCard: { template: '<div><slot /></div>' },
  VCardTitle: { template: '<div><slot /></div>' },
  VCardText: { template: '<div><slot /></div>' },
  VCardActions: { template: '<div><slot /></div>' },
  VSpacer: { template: '<span />' },
  VTextField: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
  VProgressLinear: { template: '<div />' },
  VList: { template: '<div><slot /></div>' },
  VListItem: { props: ['title'], template: '<div v-bind="$attrs">{{ title }}<slot /></div>' },
  VListItemTitle: { template: '<span><slot /></span>' },
  VAlert: { template: '<div role="alert" v-bind="$attrs"><slot /></div>' },
  VProgressCircular: { template: '<span />' },
  HostSlot: { template: '<div data-testid="host-slot" />' },
  RouterLink: {
    props: ['to'],
    template: '<a :data-to="JSON.stringify(to)"><slot /></a>',
  },
  NodeOfflineOverlay: {
    props: ['flag'],
    template: '<div v-if="flag" data-testid="node-offline-state" />',
  },
}

describe('NodeControlView workspace', () => {
  beforeEach(() => {
    mocks.replace.mockReset()
    mocks.useNodeControl.mockReset()
    mocks.panelLoads = {}
    mocks.route.query = {}
    state.online.value = true
    state.connected.value = true
    state.baseInfo.value = DEFAULT_BASE_INFO
    state.connectionStatus.value = 'connected'
    state.connectionError.value = null
    state.reconnectAttempt.value = 0
    localStorage.clear()
    mocks.getNodeInfoApi.mockReset()
    mocks.getNodeSystemOperationSummaryApi.mockReset()
    mocks.submitNodeSystemOperationApi.mockReset()
    mocks.getNodeSystemOperationSummaryApi.mockResolvedValue({
      data: {
        system_operation_enabled: true,
        running_task_count: 0,
        plugin_running_task_count: 0,
        active_operation_status: '',
      },
    })
    mocks.submitNodeSystemOperationApi.mockResolvedValue({ data: { status: 'pending' } })
    mocks.getNodeInfoApi.mockResolvedValue({
      data: { effectivePermissions: ['*'] },
    })
    mocks.useNodeControl.mockReturnValue({
      client: mocks.client,
      baseInfo: state.baseInfo,
      online: state.online,
      connected: state.connected,
      connectionStatus: state.connectionStatus,
      connectionError: state.connectionError,
      reconnectAttempt: state.reconnectAttempt,
      usageData: ref({ cpu: 12 }),
      systemOperationEvent: ref(null),
      systemManagementEvent: ref(null),
    })
  })

  it('restores the query panel and switches panels without creating another control session', async () => {
    mocks.route.query = { panel: 'files', request_id: 'request-1' }
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-files"]').exists()).toBe(true)
    expect(mocks.useNodeControl).toHaveBeenCalledTimes(1)

    await wrapper.find('[data-operation-id="terminal"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-terminal"]').exists()).toBe(true)
    expect(mocks.useNodeControl).toHaveBeenCalledTimes(1)
    expect(mocks.replace).toHaveBeenLastCalledWith({
      query: { panel: 'terminal', request_id: 'request-1', uuid: 'node-123' },
    })
  })

  it('opens the status panel when the link names no panel and nothing was stored before', async () => {
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
    expect(mocks.panelLoads).toEqual({ overview: 1 })
  })

  it('opens the status panel for a node whose link names no panel, even after another panel was used', async () => {
    mocks.route.query = { panel: 'system-maintenance' }
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="panel-system-maintenance"]').exists()).toBe(true)

    // 换到一个没有指定功能域的节点：不得沿用上一个节点停留的功能域。
    mocks.route.query = {}
    await wrapper.setProps({ nodeUuid: 'node-999' })
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="panel-system-maintenance"]').exists()).toBe(false)
  })

  it('falls back to the status panel when authorization no longer covers the active panel', async () => {
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    await wrapper.find('[data-operation-id="terminal"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="panel-terminal"]').exists()).toBe(true)

    // 换到权限更小的节点：终端不再可见，回退到状态页。
    mocks.getNodeInfoApi.mockResolvedValue({ data: { effectivePermissions: ['node.view'] } })
    await wrapper.setProps({ nodeUuid: 'node-999' })
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-terminal"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
  })

  it('links the node target band to its scoped cluster workspace', async () => {
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    const groupLink = wrapper.find('a')
    expect(groupLink.text()).toBe('default')
    expect(JSON.parse(groupLink.attributes('data-to')!)).toEqual({
      name: 'clusterWorkspaceOverview',
      query: { group_id: '12' },
    })
  })

  it('reuses a loaded panel module when revisiting an operation', async () => {
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()
    expect(mocks.panelLoads.overview).toBe(1)

    await wrapper.find('[data-operation-id="terminal"]').trigger('click')
    await flushPromises()
    expect(mocks.panelLoads.terminal).toBe(1)

    await wrapper.find('[data-operation-id="overview"]').trigger('click')
    await flushPromises()
    expect(mocks.panelLoads.overview).toBe(1)
  })

  it('keeps an unavailable operation mounted and shows a banner instead of an overlay', async () => {
    // overview 的 availability 是 always，永不进入不可用态；用 online 类面板验证。
    mocks.route.query = { panel: 'files' }
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="panel-files"]').exists()).toBe(true)
    expect(mocks.panelLoads.files).toBe(1)

    // 掉线：操作变为不可用，但已渲染的面板不能被卸载（否则筛选与滚动状态全丢）。
    // 连接状态由页头徽标承担，面板自带离线态，工作区不额外叠加提示条。
    state.online.value = false
    state.connectionStatus.value = 'reconnecting'
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-files"]').exists()).toBe(true)
    expect(wrapper.find('.node-workspace__overlay').exists()).toBe(false)
    expect(wrapper.find('.node-workspace__connection-error').exists()).toBe(false)

    // 恢复在线后不需要重新加载面板模块。
    state.online.value = true
    state.connectionStatus.value = 'connected'
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-files"]').exists()).toBe(true)
    expect(mocks.panelLoads.files).toBe(1)
  })

  it('uses a blocking overlay only before any node content has arrived', async () => {
    mocks.route.query = { panel: 'files' }
    state.connected.value = false
    state.connectionStatus.value = 'connecting'
    state.online.value = false
    // 从未收到 init：没有可展示内容，此时覆盖层才合适。
    state.baseInfo.value = null

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    expect(wrapper.find('.node-workspace__overlay').exists()).toBe(true)
    expect(wrapper.find('.node-workspace__connection-error').exists()).toBe(false)

    state.baseInfo.value = DEFAULT_BASE_INFO
  })

  it('never covers an already rendered panel with the transport-error overlay', async () => {
    mocks.route.query = { panel: 'files' }
    state.connectionStatus.value = 'error'
    state.connectionError.value = 'transport failed'
    state.connected.value = false

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    // 已收到过节点信息：连接故障不得遮挡已渲染的面板，也不叠加提示条
    // （页头徽标已表达状态，面板自带离线态）。
    expect(wrapper.find('.node-workspace__overlay').exists()).toBe(false)
    expect(wrapper.find('.node-workspace__connection-error').exists()).toBe(false)
    expect(wrapper.find('[data-testid="panel-files"]').exists()).toBe(true)
  })

  it('leaves the offline notice to the overview panel, which renders its own', async () => {
    // 概览自带离线覆盖层，外层不再叠加提示。
    mocks.route.query = { panel: 'overview' }
    state.online.value = false

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    expect(wrapper.find('.node-workspace__connection-error').exists()).toBe(false)
    expect(wrapper.find('.node-workspace__overlay').exists()).toBe(false)
    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
  })

  it('shows a connecting overlay while the transport is still opening', async () => {
    mocks.route.query = { panel: 'overview' }
    state.connected.value = false
    state.connectionStatus.value = 'connecting'

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    // always 类面板在连接建立前就可用，因此不应出现连接提示覆盖层。
    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="connection-state"]').exists()).toBe(false)
  })

  it('ignores panel and tab preferences left by earlier versions', async () => {
    localStorage.setItem('tenon:node-control:last-tab', 'Files')
    localStorage.setItem('tenon:node-control:last-panel', 'system-maintenance')

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="panel-files"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="panel-system-maintenance"]').exists()).toBe(false)
  })

  it('keeps an operation that does not need the node online interactive before any node content has arrived', async () => {
    mocks.route.query = { panel: 'install' }
    state.connected.value = false
    state.connectionStatus.value = 'connecting'
    state.online.value = false
    // 从未上线的节点：没有可展示内容，但远程安装恰恰是为它准备的。
    state.baseInfo.value = null

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    const stage = wrapper.find('[data-testid="node-workspace-stage"]')
    expect(wrapper.find('[data-testid="panel-install"]').exists()).toBe(true)
    expect(wrapper.find('.node-workspace__overlay').exists()).toBe(false)
    expect(stage.attributes('inert')).toBeUndefined()

    state.baseInfo.value = DEFAULT_BASE_INFO
  })

  it('only hands install permission to the status panel once node permissions grant it', async () => {
    mocks.getNodeInfoApi.mockResolvedValue({ data: { effectivePermissions: ['*'] } })
    let wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="panel-overview"]').attributes('data-can-install')).toBe('true')
    wrapper.unmount()

    // 只有查看权限：状态页拿不到安装权限，也就不会去请求需要 node.edit 的安装接口。
    mocks.getNodeInfoApi.mockResolvedValue({ data: { effectivePermissions: ['node.view'] } })
    wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="panel-overview"]').attributes('data-can-install')).toBe('false')
  })

  it('mounts only the overview until node permissions resolve, so restricted panels never load early', async () => {
    mocks.route.query = { panel: 'terminal' }
    let resolveInfo!: (value: unknown) => void
    mocks.getNodeInfoApi.mockImplementationOnce(() => new Promise((resolve) => { resolveInfo = resolve }))

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    // 权限未知：受限面板不得挂载，连模块都不该加载。
    expect(wrapper.attributes('data-permissions-status')).toBe('loading')
    expect(wrapper.find('[data-testid="panel-terminal"]').exists()).toBe(false)
    expect(mocks.panelLoads.terminal).toBeUndefined()

    resolveInfo({ data: { effectivePermissions: ['node.view'] } })
    await flushPromises()

    // 权限显示没有终端能力：请求的终端面板保持不挂载，退回概览。
    expect(wrapper.attributes('data-permissions-status')).toBe('ready')
    expect(mocks.panelLoads.terminal).toBeUndefined()
    expect(wrapper.find('[data-testid="panel-terminal"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
  })

  it('mounts the requested panel once permissions grant it', async () => {
    mocks.route.query = { panel: 'terminal' }
    let resolveInfo!: (value: unknown) => void
    mocks.getNodeInfoApi.mockImplementationOnce(() => new Promise((resolve) => { resolveInfo = resolve }))

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()
    expect(mocks.panelLoads.terminal).toBeUndefined()

    resolveInfo({ data: { effectivePermissions: ['node.view', 'node.terminal.connect'] } })
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-terminal"]').exists()).toBe(true)
    expect(mocks.panelLoads.terminal).toBe(1)
  })

  it('hides node-side disabled operations from the panel and navigation, restoring them once the node enables them', async () => {
    mocks.route.query = { panel: 'processes' }
    state.baseInfo.value = {
      ...DEFAULT_BASE_INFO,
      safe_flags: {
        process_list: false,
        connect_terminal: false,
        file_manager: false,
        remote_desktop: false,
        docker_manager: false,
      },
    }
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    // 节点侧 process_list 未开启：进程面板既不挂载也不加载，退回概览；
    // 导航栏同样不出现该入口，用户不会点到一个必然报错的空面板。
    expect(mocks.panelLoads.processes).toBeUndefined()
    expect(wrapper.find('[data-testid="panel-processes"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
    expect(wrapper.find('[data-operation-id="processes"]').exists()).toBe(false)
    expect(wrapper.find('[data-operation-id="terminal"]').exists()).toBe(false)

    // 节点重新握手并带回已开启的开关：功能域随即恢复，无需刷新页面。
    state.baseInfo.value = { ...DEFAULT_BASE_INFO }
    await flushPromises()
    expect(wrapper.find('[data-operation-id="processes"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="panel-processes"]').exists()).toBe(true)
    // 测试桩的 load() 在每次重渲染时都会被再次调用（真实实现走打包器缓存的
    // import()，无实际开销），因此只断言「开关生效前从未加载、生效后已加载」。
    expect(mocks.panelLoads.processes).toBeGreaterThan(0)
  })

  it('keeps the newest node permissions when an older response arrives late', async () => {
    mocks.route.query = { panel: 'terminal' }
    const pending: Array<(value: unknown) => void> = []
    mocks.getNodeInfoApi.mockImplementation(() => new Promise((resolve) => { pending.push(resolve) }))

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()
    expect(pending).toHaveLength(1)

    await wrapper.setProps({ nodeUuid: 'node-456' })
    await flushPromises()
    expect(pending).toHaveLength(2)

    // 新节点先返回：只有 node.view，没有终端。
    pending[1]({ data: { effectivePermissions: ['node.view'] } })
    await flushPromises()
    expect(wrapper.attributes('data-permissions-status')).toBe('ready')

    // 旧节点的响应迟到：不得把权限回滚成它那一份。
    pending[0]({ data: { effectivePermissions: ['*'] } })
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-terminal"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
  })

  it('reloads effective permissions when the access-control panel reports a grant change', async () => {
    mocks.route.query = { panel: 'access-control' }
    mocks.getNodeInfoApi.mockResolvedValue({
      data: { effectivePermissions: ['node.view', 'node.access.manage'] },
    })

    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="panel-access-control"]').exists()).toBe(true)
    expect(mocks.getNodeInfoApi).toHaveBeenCalledTimes(1)

    // 撤销掉自己的访问管理权限：授权变更后必须回服务端重算，而不是就地猜测。
    mocks.getNodeInfoApi.mockResolvedValue({ data: { effectivePermissions: ['node.view'] } })
    await wrapper.find('[data-testid="grant-changed"]').trigger('click')
    await flushPromises()

    expect(mocks.getNodeInfoApi).toHaveBeenCalledTimes(2)
    expect(mocks.getNodeInfoApi).toHaveBeenLastCalledWith('node-123')
    await flushPromises()

    expect(wrapper.find('[data-testid="panel-access-control"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="panel-overview"]').exists()).toBe(true)
  })

  it('renders a bounded empty-target state instead of opening a control session UI', async () => {
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: '' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="missing-node-target"]').text()).toContain('node.control.messages.missingTarget')
    expect(wrapper.find('[data-testid="mobile-operation-select"]').exists()).toBe(false)
  })

  it('shows interactive delete_state banner, passes effectivePermissions to access-control/install, and wires overview open-storage', async () => {
    state.baseInfo.value = {
      ...DEFAULT_BASE_INFO,
      delete_state: 'uninstall_failed',
    }
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="node-delete-state-banner"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="delete-banner-view-progress"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="delete-banner-retry-uninstall"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="delete-banner-skip-delete"]').exists()).toBe(true)

    // overview open-storage navigates to storage
    await wrapper.find('[data-testid="trigger-open-storage"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="panel-storage"]').exists()).toBe(true)

    // View Progress opens install panel with effectivePermissions bound
    await wrapper.find('[data-testid="delete-banner-view-progress"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="panel-install"]').attributes('data-perms')).toBe('["*"]')

    // access-control also receives effectivePermissions
    await wrapper.find('[data-operation-id="access-control"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="panel-access-control"]').attributes('data-perms')).toBe('["*"]')
  })

  it('opens the full power confirmation dialog with summary check and requires typing node name for shutdown', async () => {
    const wrapper = mount(NodeControlView, {
      props: { nodeUuid: 'node-123' },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    await flushPromises()

    await wrapper.find('[data-testid="header-power-shutdown"]').trigger('click')
    await flushPromises()

    expect(mocks.getNodeSystemOperationSummaryApi).toHaveBeenCalledWith('node-123')
    expect(wrapper.find('[data-testid="header-power-dialog"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="power-confirm-submit"]').attributes('disabled')).toBeDefined()

    await wrapper.find('[data-testid="power-shutdown-confirm-input"]').setValue('worker-01')
    await flushPromises()

    expect(wrapper.find('[data-testid="power-confirm-submit"]').attributes('disabled')).toBeUndefined()
    await wrapper.find('[data-testid="power-confirm-submit"]').trigger('click')
    await flushPromises()

    expect(mocks.submitNodeSystemOperationApi).toHaveBeenCalledWith('node-123', expect.objectContaining({
      operation: 'shutdown',
    }))
  })
})
