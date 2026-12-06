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

const stubs = {
  'v-alert': { template: '<div><slot /></div>' },
  'v-btn': { template: '<button :data-testid="$attrs[\'data-testid\']" @click="$emit(\'click\')"><slot /></button>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-icon': { template: '<i><slot /></i>' },
  'v-progress-circular': { template: '<span />' },
  'v-progress-linear': { template: '<div />' },
  'v-select': { template: '<div />' },
  'v-skeleton-loader': { template: '<div />' },
  'v-switch': { template: '<div />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-text-field': { template: '<input />' },
  'v-textarea': { template: `<textarea :data-testid="$attrs['data-testid']" :rows="$attrs.rows" />` },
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
    ;(dialogs.confirm as any).mockReset()
    ;(dialogs.showVerifyTwoFactorDialog as any).mockReset()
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
    ;(dialogs.showVerifyTwoFactorDialog as any).mockResolvedValue('123456')

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
        nodeBaseInfo: {
          node_name: '测试节点',
        },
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
    expect(dialogs.showVerifyTwoFactorDialog).toHaveBeenCalled()
    expect(apiMocks.startApi).toHaveBeenCalledWith('node-123', {
      action: 'install',
      code: '123456',
      allow_unknown_host: false,
      use_saved_credential: false,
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
    ;(dialogs.showVerifyTwoFactorDialog as any).mockResolvedValue('654321')

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
      },
      global: {
        stubs,
      },
    })

    await flushPromises()
    await wrapper.find('[data-testid="node-install-delete-credential"]').trigger('click')
    await flushPromises()

    expect(dialogs.confirm).toHaveBeenCalled()
    expect(dialogs.showVerifyTwoFactorDialog).toHaveBeenCalled()
    expect(apiMocks.deleteApi).toHaveBeenCalledWith('node-123', '654321')
    expect(message.showSuccess).toHaveBeenCalled()
  })

  it('renders remote install controls as a single-flow form without nested cards', async () => {
    apiMocks.getCredentialApi.mockResolvedValue({ data: { exists: false } })
    apiMocks.listTasksApi.mockResolvedValue({ data: { list: [] } })

    const wrapper = mount(NodeInstallManager, {
      props: {
        nodeUuid: 'node-123',
        nodeBaseInfo: {
          node_name: '测试节点',
        },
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
    expect(wrapper.text()).toContain('node.control.install.actions.cancel')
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
})
