import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'

const apiMocks = vi.hoisted(() => ({
  getCredentialApi: vi.fn(),
  listTasksApi: vi.fn(),
  getTaskApi: vi.fn(),
  startApi: vi.fn(),
  cancelApi: vi.fn(),
  deleteApi: vi.fn(),
  testCredentialApi: vi.fn(),
  saveCredentialApi: vi.fn(),
  probeSshApi: vi.fn(),
}))

class MockNodeInstallTaskStreamClient {
  static instances: MockNodeInstallTaskStreamClient[] = []
  private handler: ((event: any) => void) | null = null
  connect = vi.fn(async () => {})
  close = vi.fn()

  constructor(public readonly options: any) {
    MockNodeInstallTaskStreamClient.instances.push(this)
  }

  onEvent(handler: (event: any) => void) {
    this.handler = handler
  }

  emit(event: any) {
    this.handler?.(event)
  }
}

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, unknown>) => {
        if (!params) return key
        const suffix = Object.entries(params)
          .map(([name, value]) => `${name}=${String(value)}`)
          .join(',')
        return `${key}(${suffix})`
      },
    }),
  }
})

vi.mock('@/shared/api/node_install', () => ({
  getNodeInstallCredentialApi: (...args: any[]) => apiMocks.getCredentialApi(...args),
  listNodeInstallTasksApi: (...args: any[]) => apiMocks.listTasksApi(...args),
  getNodeInstallTaskApi: (...args: any[]) => apiMocks.getTaskApi(...args),
  startNodeInstallApi: (...args: any[]) => apiMocks.startApi(...args),
  cancelNodeInstallApi: (...args: any[]) => apiMocks.cancelApi(...args),
  deleteNodeInstallCredentialApi: (...args: any[]) => apiMocks.deleteApi(...args),
  testNodeInstallCredentialApi: (...args: any[]) => apiMocks.testCredentialApi(...args),
  saveNodeInstallCredentialApi: (...args: any[]) => apiMocks.saveCredentialApi(...args),
  probeNodeSshApi: (...args: any[]) => apiMocks.probeSshApi(...args),
  getNodeSafeConfigSchemaApi: vi.fn().mockResolvedValue({ data: { presets: {} } }),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/shared/realtime/nodeInstallTaskStream', () => ({
  createNodeInstallTaskStreamClient: (options: any) => new MockNodeInstallTaskStreamClient(options),
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: {
    confirm: vi.fn(),
    showVerifyTwoFactorDialog: vi.fn(),
  },
}))

const twoFactorMocks = vi.hoisted(() => ({
  collectOperationTwoFactorCode: vi.fn(),
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: () => twoFactorMocks.collectOperationTwoFactorCode(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: vi.fn(),
    showSuccess: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

import dialogs from '@/scripts/utils/dialogs'
import message from '@/scripts/utils/message'
import NodeInstallManager from './nodeInstallManager.vue'

const NODE_UUID = 'fc2bd0c4-b444-422e-9753-42a5bd2fc28b'
/** 同一节点在地址栏里的另一种写法：不带连字符。 */
const COMPACT_NODE_UUID = 'fc2bd0c4b444422e975342a5bd2fc28b'

const stubs = {
  'v-alert': { template: '<div><slot /></div>' },
  'v-btn': { template: '<button :data-testid="$attrs[\'data-testid\']" @click="$emit(\'click\')"><slot /></button>' },
  'v-card': { template: '<div class="v-card-stub"><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-dialog': {
    props: ['modelValue'],
    template: '<div v-if="modelValue" class="v-dialog-stub"><slot /></div>',
  },
  'v-icon': { template: '<i><slot /></i>' },
  'v-pagination': {
    props: ['modelValue', 'length'],
    emits: ['update:modelValue'],
    template: '<nav data-testid="node-install-task-pagination"><button type="button" data-testid="next-page" @click="$emit(\'update:modelValue\', modelValue + 1)">next</button></nav>',
  },
  'v-progress-circular': { template: '<span />' },
  'v-progress-linear': { template: '<div />' },
  'v-select': { template: '<div />' },
  'v-skeleton-loader': { template: '<div />' },
  'v-switch': { template: '<div />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-text-field': { template: '<input />' },
  'v-textarea': { template: `<textarea :data-testid="$attrs['data-testid']" :rows="$attrs.rows" />` },
  'v-expand-transition': { template: '<div><slot /></div>' },
  VExpandTransition: { template: '<div><slot /></div>' },
  ExpandTransition: { template: '<div><slot /></div>' },
  'v-expansion-panels': { template: '<div><slot /></div>' },
  'v-expansion-panel': { template: '<div><slot /></div>' },
  'v-expansion-panel-title': { template: '<div><slot /></div>' },
  'v-expansion-panel-text': { template: '<div><slot /></div>' },
  NodeAgentUpgradeBanner: { template: '<div data-testid="agent-upgrade-banner-stub" />' },
  SshCredentialDialog: { template: '<div data-testid="ssh-credential-dialog-stub" />' },
  ManualDeployGuide: {
    props: ['nodeUuid', 'nodeName', 'requireOtp', 'canViewCredentials'],
    template: '<div data-testid="manual-deploy-guide-stub" :data-node="nodeUuid" :data-require-otp="String(requireOtp)" :data-can-view="String(canViewCredentials)" />',
  },
}

describe('nodeInstallManager', () => {
  beforeEach(() => {
    MockNodeInstallTaskStreamClient.instances = []
    apiMocks.getCredentialApi.mockReset()
    apiMocks.listTasksApi.mockReset()
    apiMocks.getTaskApi.mockReset()
    apiMocks.startApi.mockReset()
    apiMocks.cancelApi.mockReset()
    apiMocks.deleteApi.mockReset()
    apiMocks.probeSshApi.mockReset()
    ;(dialogs.confirm as any).mockReset()
    ;(dialogs.showVerifyTwoFactorDialog as any).mockReset()
    twoFactorMocks.collectOperationTwoFactorCode.mockReset()
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('')
    ;(message.showError as any).mockReset()
    ;(message.showSuccess as any).mockReset()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('submits install requests and ingests stream updates', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-1',
        node_uuid: 'node-123',
        node_name: '测试节点',
        action: 1,
        status: 2,
        target_host: '10.0.0.8',
        target_os: 'linux',
        target_arch: 'x86_64',
        worker_task_id: 'worker-1',
        created_at: '2026-06-20T10:00:00Z',
        logs: [
          {
            sequence: 1,
            step: 'prepare',
            message: '开始准备',
            progress_current: 1,
            progress_total: 4,
          },
        ],
      },
    })
    apiMocks.startApi.mockResolvedValue({ data: { task_id: 'task-1' } })
    ;(dialogs.confirm as any).mockResolvedValue(true)
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('123456')

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
      },
      global: {
        stubs,
      },
    })

    await flushPromises()

    const vm = wrapper.vm as any
    vm.form.ssh.host = '10.0.0.8'
    vm.form.ssh.port = 22
    vm.form.ssh.username = 'root'
    vm.form.ssh.auth_method = 'password'
    vm.form.ssh.password = 'Password#1'

    await wrapper.find('[data-testid="node-install-start"]').trigger('click')
    await flushPromises()

    expect(dialogs.confirm).toHaveBeenCalled()
    expect(twoFactorMocks.collectOperationTwoFactorCode).toHaveBeenCalled()
    expect(apiMocks.startApi).toHaveBeenCalledWith('node-123', {
      action: 'install',
      code: '123456',
      allow_unknown_host: false,
      provision_ssh_key: true,
      auto_elevate_root: true,
      use_saved_credential: false,
      save_credential: true,
      ssh: {
        host: '10.0.0.8',
        port: 22,
        username: 'root',
        auth_method: 'password',
        password: 'Password#1',
        private_key: '',
        passphrase: '',
      },
    })
    expect(apiMocks.getTaskApi).toHaveBeenCalledWith('node-123', 'task-1')
    expect(message.showSuccess).toHaveBeenCalled()

    expect(MockNodeInstallTaskStreamClient.instances).toHaveLength(1)
    MockNodeInstallTaskStreamClient.instances[0].emit({
      task_id: 'task-1',
      node_uuid: 'node-123',
      node_name: '测试节点',
      action: 1,
      status: 2,
      target_host: '10.0.0.8',
      step: 'download_binary',
      log: {
        sequence: 2,
        step: 'download_binary',
        message: '下载二进制',
        progress_current: 2,
        progress_total: 4,
      },
    })

    await flushPromises()
    expect(wrapper.text()).toContain('task-1')
    expect(wrapper.text()).toContain('download_binary')
    expect(wrapper.get('[role="log"]').text()).toContain('下载二进制')
  })

  it('deletes the saved credential after confirmation and otp verification', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({
      data: {
        exists: true,
        host: '10.0.0.8',
        port: 22,
        username: 'root',
        auth_method: 1,
        host_key_sha256: 'abc',
        updated_at: '2026-06-20T10:00:00Z',
      },
    })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })
    apiMocks.deleteApi.mockResolvedValue({ data: {} })
    ;(dialogs.confirm as any).mockResolvedValue(true)
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('654321')

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
      },
      global: {
        stubs,
      },
    })

    await flushPromises()
    const deleteButton = wrapper.find('[data-testid="node-install-delete-credential"]')
    expect(deleteButton.attributes('color')).toBe('error')
    await deleteButton.trigger('click')
    await flushPromises()

    expect(dialogs.confirm).toHaveBeenCalled()
    expect(twoFactorMocks.collectOperationTwoFactorCode).toHaveBeenCalled()
    expect(apiMocks.deleteApi).toHaveBeenCalledWith('node-123', '654321')
    expect(message.showSuccess).toHaveBeenCalled()
  })

  it('renders remote install controls as a single-flow form without nested cards', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
      },
      global: {
        stubs,
      },
    })

    await flushPromises()

    expect(wrapper.find('[data-testid="node-install-form-shell"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-primary-row"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-ssh-fields"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-action-row"]').exists()).toBe(true)
    expect(wrapper.find('.node-install-form__group').exists()).toBe(false)
    expect(wrapper.find('.node-install-panel__section').exists()).toBe(false)
    expect(wrapper.find('[data-testid="node-install-setup-group"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="node-install-ssh-group"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="node-install-advanced-group"]').exists()).toBe(false)
  })

  it('keeps the task table hidden while empty tasks are still loading', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockReturnValue(new Promise(() => {}))

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
      },
      global: {
        stubs,
      },
    })

    await flushPromises()

    expect(wrapper.text()).not.toContain('node.control.install.tasks.fields.time')
    expect(wrapper.text()).not.toContain('node.control.install.tasks.fields.action')
  })

  it('treats waiting-online tasks as active cancellable tasks', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({
      data: {
        list: [{
          task_id: 'task-waiting',
          node_uuid: 'node-123',
          action: 1,
          status: 6,
          target_host: '10.0.0.8',
          progress: { current: 5, total: 6 },
          log: { message: '等待上线' },
        }],
      },
    })
    apiMocks.getTaskApi.mockResolvedValue({
      data: {
        task_id: 'task-waiting',
        node_uuid: 'node-123',
        action: 1,
        status: 6,
        target_host: '10.0.0.8',
        logs: [],
        progress: { current: 5, total: 6 },
      },
    })

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
      },
      global: {
        stubs,
      },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('task-waiting')
    expect(wrapper.text()).toContain('node.control.install.status.waiting_online')
    expect(wrapper.find('.node-install-active-task [aria-label="node.control.install.actions.cancel"]').exists()).toBe(true)
    expect(wrapper.find('.node-install-active-task').text()).not.toContain('node.control.install.status.waiting_online')
  })

  it('renders compact private-key import controls for private-key auth', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
      },
      global: {
        stubs,
      },
    })

    await flushPromises()
    ;(wrapper.vm as any).form.ssh.auth_method = 'private_key'
    await nextTick()

    expect(wrapper.find('[data-testid="node-install-private-key-row"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-private-key-row"]').classes()).toContain('node-install-form__wide-row')
    expect(wrapper.find('[data-testid="node-install-passphrase-field"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-import-private-key"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-private-key-file"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-private-key-textarea"]').attributes('rows')).toBe('3')
  })

  it('reads selected private-key files in the browser without calling install APIs', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })
    const privateKey = '-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----\n'

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
      },
      global: {
        stubs,
      },
    })

    await flushPromises()
    ;(wrapper.vm as any).form.ssh.auth_method = 'private_key'
    await nextTick()

    const input = wrapper.find<HTMLInputElement>('[data-testid="node-install-private-key-file"]')
    const file = new File([privateKey], 'id_ed25519', { type: 'text/plain' })
    Object.defineProperty(input.element, 'files', {
      value: [file],
      configurable: true,
    })

    await input.trigger('change')
    await flushPromises()

    expect((wrapper.vm as any).form.ssh.private_key).toBe(privateKey)
    expect(apiMocks.startApi).not.toHaveBeenCalled()
    expect(message.showSuccess).toHaveBeenCalledWith(
      null,
      'node.control.install.messages.privateKeyLoaded(name=id_ed25519)',
    )
  })

  it('shows a progress entry for the latest install task and opens its progress', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({
      data: { list: [{ task_id: 'task-failed', node_uuid: 'node-123', action: 1, status: 4, target_host: '10.0.0.8' }] },
    })
    apiMocks.getTaskApi.mockResolvedValue({
      data: { task_id: 'task-failed', node_uuid: 'node-123', action: 1, status: 4, target_host: '10.0.0.8', error_message: 'boom', logs: [] },
    })

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123' },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="node-install-progress-dialog"]').exists()).toBe(false)
    const entry = wrapper.find('[data-testid="node-install-progress"]')
    expect(entry.exists()).toBe(true)
    expect(entry.attributes('aria-label')).toBe('node.control.install.wizard.steps.progress')
    expect(wrapper.find('.node-install-panel__toolbar [data-testid="node-install-progress"]').exists()).toBe(false)

    await entry.trigger('click')
    await flushPromises()

    expect(apiMocks.getTaskApi).toHaveBeenLastCalledWith('node-123', 'task-failed')
    const dialog = wrapper.find('[data-testid="node-install-progress-dialog"]')
    expect(dialog.exists()).toBe(true)
    expect(dialog.text()).toContain('boom')
    expect(dialog.text()).toContain('retryWithNewCredential')
  })

  it('shows the progress entry on the latest task including uninstall tasks', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({
      data: {
        list: [
          { task_id: 'task-uninstall', node_uuid: 'node-123', action: 3, status: 3 },
          { task_id: 'task-install', node_uuid: 'node-123', action: 1, status: 4 },
        ],
      },
    })
    apiMocks.getTaskApi.mockResolvedValue({ data: { task_id: 'task-uninstall', status: 3, logs: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123' },
      global: { stubs },
    })
    await flushPromises()

    await wrapper.find('[data-testid="node-install-progress"]').trigger('click')
    await flushPromises()

    expect(apiMocks.getTaskApi).toHaveBeenLastCalledWith('node-123', 'task-uninstall')
  })

  it('hides the progress entry when the node has no tasks', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({
      data: { list: [] },
    })

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123' },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="node-install-progress"]').exists()).toBe(false)
  })

  it('ingests stream updates only for the current node, whatever spelling the link used', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: COMPACT_NODE_UUID },
      global: { stubs },
    })
    await flushPromises()
    const client = MockNodeInstallTaskStreamClient.instances[0]
    expect(client).toBeDefined()

    client!.emit({ task_id: 'task-other', node_uuid: '11111111-2222-3333-4444-555555555555', action: 1, status: 2 })
    await flushPromises()
    expect(wrapper.text()).not.toContain('task-other')

    // 任务流里是接口返回的标准写法，与地址栏里不带连字符的写法指向同一节点。
    client!.emit({ task_id: 'task-own', node_uuid: NODE_UUID, action: 1, status: 2, target_host: '10.0.0.8' })
    await flushPromises()
    expect(wrapper.text()).toContain('task-own')
  })

  it('silently reconciles snapshots on initial subscription and reconnect', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123' },
      global: { stubs },
    })
    await flushPromises()
    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(1)

    const client = MockNodeInstallTaskStreamClient.instances[0]
    client.options.onStatus('open')
    await flushPromises()
    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(2)

    // 断线重连后补拉一次，接住没有订阅期间的任务变更；不弹提示。
    client.options.onStatus('reconnecting')
    client.options.onStatus('open')
    await flushPromises()

    expect(apiMocks.listTasksApi).toHaveBeenCalledTimes(3)
    expect(message.showSuccess).not.toHaveBeenCalled()
  })

  it('gates SSH install and credential write actions when canEdit is false', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({
      data: {
        exists: true,
        host: '10.0.0.8',
        port: 22,
        username: 'root',
        auth_method: 1,
      },
    })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123', canEdit: false },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="node-install-readonly-hint"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-start"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="node-install-edit-credential"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="node-install-delete-credential"]').exists()).toBe(false)
  })

  it('paginates install tasks when maxPage > 1', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({
      data: {
        list: [{ task_id: 'task-p1', node_uuid: 'node-123', action: 1, status: 3 }],
        maxPage: 3,
        currentPage: 1,
        total: 45,
      },
    })
    apiMocks.getTaskApi.mockResolvedValue({ data: { task_id: 'task-p1', status: 3, logs: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123' },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="node-install-task-pagination"]').exists()).toBe(true)
    await wrapper.find('[data-testid="next-page"]').trigger('click')
    await flushPromises()
    expect(apiMocks.listTasksApi).toHaveBeenLastCalledWith('node-123', { page: 2, pageSize: 20 })
  })

  it('hides inline SSH install form when node is online and shows compact Agent Maintenance card with reinstall/uninstall dialogs', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({
      data: {
        exists: true,
        host: '10.0.0.8',
        port: 22,
        username: 'root',
        auth_method: 1,
        updated_at: '2026-06-20T10:00:00Z',
      },
    })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })
    apiMocks.startApi.mockResolvedValue({ data: { task_id: 'task-reinstall-1' } })
    apiMocks.getTaskApi.mockResolvedValue({ data: { task_id: 'task-reinstall-1', action: 2, status: 2, logs: [] } })
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('654321')

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123', online: true },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="node-install-form-shell"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="node-install-maintenance-card"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-edit-credential"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-open-reinstall"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-open-uninstall"]').exists()).toBe(true)

    await wrapper.find('[data-testid="node-install-open-reinstall"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="node-install-maintenance-dialog"]').exists()).toBe(true)

    await wrapper.find('[data-testid="node-install-maintenance-submit"]').trigger('click')
    await flushPromises()

    expect(apiMocks.startApi).toHaveBeenCalledWith('node-123', expect.objectContaining({
      action: 'reinstall',
      use_saved_credential: true,
      code: '654321',
    }))
  })

  it('switches between SSH and Manual deploy modes on offline nodes and passes OTP/permission props', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
        online: false,
        canViewCredentials: false,
      },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="node-install-mode-switch"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="node-install-form-shell"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="manual-deploy-guide-stub"]').exists()).toBe(false)

    await wrapper.get('[data-testid="node-install-mode-manual"] input').setValue(true)
    await nextTick()

    const manual = wrapper.find('[data-testid="manual-deploy-guide-stub"]')
    expect(manual.exists()).toBe(true)
    expect(manual.attributes('data-node')).toBe('node-123')
    expect(manual.attributes('data-require-otp')).toBe('true')
    expect(manual.attributes('data-can-view')).toBe('false')
  })

  it('syncs SafeConfigSelector presets with enableDocker and pins probed SSH fingerprint on submit', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })
    apiMocks.probeSshApi.mockResolvedValue({
      data: {
        ok: true,
        host: '10.0.0.9',
        port: 22,
        username: 'root',
        os: 'linux',
        arch: 'x86_64',
        host_key_sha256: 'SHA256:probedKey123',
        latency_ms: 15,
        privilege_status: 'root',
        artifact_available: true,
        artifact_version: '0.2.0',
      },
    })
    apiMocks.startApi.mockResolvedValue({ data: { task_id: 'task-probed' } })
    apiMocks.getTaskApi.mockResolvedValue({ data: { task_id: 'task-probed', status: 2, logs: [] } })
    ;(dialogs.confirm as any).mockResolvedValue(true)
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('111222')

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123', online: false },
      global: { stubs },
    })
    await flushPromises()

    const vm = wrapper.vm as any
    vm.form.ssh.host = '10.0.0.9'
    vm.form.ssh.port = 22
    vm.form.ssh.username = 'root'
    vm.form.ssh.password = 'Secret#1'

    await wrapper.get('[data-testid="safe-preset-docker_host"]').trigger('click')
    await nextTick()
    expect(vm.form.enableDocker).toBe(true)

    await wrapper.get('[data-testid="node-install-probe-btn"]').trigger('click')
    await flushPromises()
    expect(apiMocks.probeSshApi).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="node-install-probe-status"]').text()).toContain('linux/x86_64')

    await wrapper.get('[data-testid="node-install-start"]').trigger('click')
    await flushPromises()
    expect(apiMocks.startApi).toHaveBeenCalledWith('node-123', expect.objectContaining({
      enable_docker: true,
      safe_config: expect.objectContaining({ docker_manager: true }),
      ssh: expect.objectContaining({
        host: '10.0.0.9',
        host_key_sha256: 'SHA256:probedKey123',
      }),
    }))
  })

  it('bidirectionally syncs form.enableDocker with safeConfig docker flags and marks safeConfigDirty', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123', online: false },
      global: { stubs },
    })
    await flushPromises()

    const vm = wrapper.vm as any
    vm.form.enableDocker = true
    await nextTick()
    expect(vm.safeConfig.docker_manager).toBe(true)
    expect(vm.safeConfig.docker_image_manage).toBe(true)
    expect(vm.safeConfig.docker_container_manage).toBe(true)
    expect(vm.safeConfig.docker_network_manage).toBe(true)
    expect(vm.safeConfig.docker_volume_manage).toBe(true)
    expect(vm.safeConfigDirty).toBe(true)

    vm.form.enableDocker = false
    await nextTick()
    expect(vm.safeConfig.docker_manager).toBe(false)
    expect(vm.safeConfig.docker_image_manage).toBe(false)
    expect(vm.safeConfig.docker_container_manage).toBe(false)
    expect(vm.safeConfig.docker_network_manage).toBe(false)
    expect(vm.safeConfig.docker_volume_manage).toBe(false)

    // 自定义仅开启只读 docker_manager 时，只同步 form.enableDocker=true，不得静默提权 4 个写子开关
    vm.handleSafeConfigUpdate({
      ...vm.safeConfig,
      docker_manager: true,
      docker_image_manage: false,
      docker_container_manage: false,
      docker_network_manage: false,
      docker_volume_manage: false,
    })
    await nextTick()
    expect(vm.form.enableDocker).toBe(true)
    expect(vm.safeConfig.docker_manager).toBe(true)
    expect(vm.safeConfig.docker_image_manage).toBe(false)
    expect(vm.safeConfig.docker_container_manage).toBe(false)
    expect(vm.safeConfig.docker_network_manage).toBe(false)
    expect(vm.safeConfig.docker_volume_manage).toBe(false)
  })

  it('disables allowUnknownHost switch and forces allow_unknown_host=false after SSH probe pins fingerprint', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })
    apiMocks.probeSshApi.mockResolvedValue({
      data: {
        ok: true,
        host: '10.0.0.15',
        port: 22,
        username: 'root',
        os: 'linux',
        arch: 'x86_64',
        host_key_sha256: 'SHA256:pinnedControlFp',
        latency_ms: 12,
        privilege_status: 'root',
        artifact_available: true,
        artifact_version: '0.2.0',
      },
    })
    apiMocks.startApi.mockResolvedValue({ data: { task_id: 'task-pinned-fp' } })
    apiMocks.getTaskApi.mockResolvedValue({ data: { task_id: 'task-pinned-fp', status: 2, logs: [] } })
    ;(dialogs.confirm as any).mockResolvedValue(true)
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('222333')

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123', online: false },
      global: { stubs },
    })
    await flushPromises()

    const vm = wrapper.vm as any
    vm.form.ssh.host = '10.0.0.15'
    vm.form.ssh.port = 22
    vm.form.ssh.username = 'root'
    vm.form.ssh.password = 'Secret#1'
    vm.form.allowUnknownHost = true

    await wrapper.get('[data-testid="node-install-probe-btn"]').trigger('click')
    await flushPromises()
    expect(vm.form.allowUnknownHost).toBe(false)
    expect(wrapper.get('[data-testid="node-install-allow-unknown-host"]').attributes('disabled')).toBe('true')

    // 即使程序路径把 allowUnknownHost 置回 true，提交载荷仍强制 allow_unknown_host: false
    vm.form.allowUnknownHost = true
    await wrapper.get('[data-testid="node-install-start"]').trigger('click')
    await flushPromises()

    expect(apiMocks.startApi).toHaveBeenCalledWith('node-123', expect.objectContaining({
      allow_unknown_host: false,
      ssh: expect.objectContaining({
        host_key_sha256: 'SHA256:pinnedControlFp',
      }),
    }))

    // 切换为「使用已保存凭据」时清理临时主机探测结果，并解除 allowUnknownHost 开关禁用
    vm.savedCredential = {
      exists: true,
      host: '10.0.0.99',
      port: 22,
      username: 'root',
      auth_method: 1,
    }
    vm.form.useSavedCredential = true
    await nextTick()
    expect(vm.probedHostKeySha256).toBe('')
    expect(wrapper.find('[data-testid="node-install-probe-status"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="node-install-allow-unknown-host"]').attributes('disabled')).toBe('false')
  })

  it('auto-disables provisionSshKey when saveCredential is turned off and omits provision_ssh_key on submit', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })
    apiMocks.startApi.mockResolvedValue({ data: { task_id: 'task-nosave' } })
    apiMocks.getTaskApi.mockResolvedValue({ data: { task_id: 'task-nosave', status: 2, logs: [] } })
    ;(dialogs.confirm as any).mockResolvedValue(true)
    twoFactorMocks.collectOperationTwoFactorCode.mockResolvedValue('111222')

    const wrapper = mount(NodeInstallManager, {
      props: { nodeUuid: 'node-123', online: false },
      global: { stubs },
    })
    await flushPromises()

    const vm = wrapper.vm as any
    vm.form.ssh.host = '10.0.0.12'
    vm.form.ssh.port = 22
    vm.form.ssh.username = 'root'
    vm.form.ssh.password = 'Secret#1'
    expect(vm.form.saveCredential).toBe(true)
    expect(vm.form.provisionSshKey).toBe(true)

    vm.form.saveCredential = false
    await nextTick()
    expect(vm.form.provisionSshKey).toBe(false)
    expect(wrapper.get('[data-testid="node-install-provision-ssh-key"]').attributes('disabled')).toBe('true')

    await wrapper.get('[data-testid="node-install-start"]').trigger('click')
    await flushPromises()

    const [, payload] = apiMocks.startApi.mock.calls.at(-1) as [string, Record<string, unknown>]
    expect(payload.save_credential).toBe(false)
    expect(payload.provision_ssh_key).toBeUndefined()
  })
})
