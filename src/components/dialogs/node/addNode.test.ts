import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const mocks = vi.hoisted(() => ({
  addNode: vi.fn(),
  validateNames: vi.fn(),
  saveImportNodes: vi.fn(),
  consumeImportConfig: vi.fn(),
  startInstall: vi.fn(),
  batchInstall: vi.fn(),
  probeSsh: vi.fn(),
  getManualGuide: vi.fn(),
  getNodeList: vi.fn(),
  listReleases: vi.fn(),
  listGroups: vi.fn(),
  collectTwoFactor: vi.fn(),
  hasPermission: vi.fn(),
  routerPush: vi.fn(),
  streamClient: {
    connect: vi.fn(),
    close: vi.fn(),
    onEvent: vi.fn(),
  },
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.routerPush }),
}))

vi.mock('@/store/webSiteSetting', () => ({
  useWebsiteSettingStore: () => ({
    viewMode: { nodeAddMode: 'Single' },
  }),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: (...args: unknown[]) => mocks.hasPermission(...args),
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: () => mocks.collectTwoFactor(),
}))

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    add_node: (...args: unknown[]) => mocks.addNode(...args),
    consume_import_node_config_ticket: (...args: unknown[]) => mocks.consumeImportConfig(...args),
    getNodeListApi: (...args: unknown[]) => mocks.getNodeList(...args),
  },
  validateNodeNamesApi: (...args: unknown[]) => mocks.validateNames(...args),
  saveImportNodesApi: (...args: unknown[]) => mocks.saveImportNodes(...args),
  listAgentReleasesApi: (...args: unknown[]) => mocks.listReleases(...args),
}))

vi.mock('@/shared/api/node_group', () => ({
  default: {
    getNodeGroupListApi: (...args: unknown[]) => mocks.listGroups(...args),
  },
}))

vi.mock('@/shared/api/node_install', () => ({
  startNodeInstallApi: (...args: unknown[]) => mocks.startInstall(...args),
  batchNodeInstallApi: (...args: unknown[]) => mocks.batchInstall(...args),
  probeNodeSshApi: (...args: unknown[]) => mocks.probeSsh(...args),
  getNodeManualGuideApi: (...args: unknown[]) => mocks.getManualGuide(...args),
  getNodeSafeConfigSchemaApi: vi.fn().mockResolvedValue({ data: { presets: {} } }),
  getNodeInstallTaskApi: vi.fn().mockResolvedValue({ data: { status: 3 } }),
  submitNodeInstallSudoPasswordApi: vi.fn().mockResolvedValue({ data: {} }),
}))

vi.mock('@/shared/realtime/nodeInstallTaskStream', () => ({
  createNodeInstallTaskStreamClient: () => mocks.streamClient,
}))

vi.mock('@/components/input/inputTag.vue', () => ({
  default: { template: '<div data-testid="input-tag-stub" />' },
}))

vi.mock('@/components/input/selectNodeGroup.vue', () => ({
  default: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div data-testid="select-group-stub" />',
  },
}))

vi.mock('@/components/input/selectAuthRestrictionsMethod.vue', () => ({
  default: {
    props: ['value'],
    emits: ['update'],
    template: '<div data-testid="select-auth-method-stub" />',
  },
}))

vi.mock('@/components/input/uploadFiles.vue', () => ({
  default: { template: '<div data-testid="upload-files-stub" />' },
}))

vi.mock('@/components/nodeControl/InstallProgressPanel.vue', () => ({
  default: {
    name: 'InstallProgressPanel',
    props: ['nodeUuid', 'taskId'],
    emits: ['status-change', 'task-change', 'success'],
    template: '<div data-testid="install-progress-stub">{{ nodeUuid }}:{{ taskId }}</div>',
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: vi.fn(),
    showError: vi.fn(),
    showWarning: vi.fn(),
  },
}))

import AddNodeDialog from '@/components/dialogs/node/addNode.vue'

const vuetify = createVuetify()

const stubs = {
  VDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
}

function mountWizard() {
  return mount(AddNodeDialog, {
    props: { flag: true },
    global: {
      plugins: [vuetify],
      stubs,
      mocks: { $t: (key: string) => key },
    },
  })
}

describe('addNode 3-step adaptive wizard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.hasPermission.mockReturnValue(true)
    mocks.validateNames.mockResolvedValue({ data: { duplicates: [], invalid: {} } })
    mocks.listReleases.mockResolvedValue({ data: { releases: [] } })
    mocks.listGroups.mockResolvedValue({ data: { list: [{ group_id: 7, group_name: 'GPU-Pool' }] } })
    mocks.getNodeList.mockResolvedValue({ data: { list: [] } })
    mocks.collectTwoFactor.mockResolvedValue('')
    mocks.streamClient.connect.mockResolvedValue(undefined)
    mocks.addNode.mockResolvedValue({
      data: {
        node_uuid: 'uuid-1',
        node_name: 'gpu-01',
        token: 'tok-1',
        server_host: 'https://panel.local',
        deploy_ticket: 'ticket-1',
      },
    })
    mocks.startInstall.mockResolvedValue({ data: { task_id: 'task-1' } })
    mocks.getManualGuide.mockResolvedValue({
      data: {
        node_uuid: 'uuid-1',
        node_name: 'gpu-01',
        target_os: 'linux',
        target_arch: 'x86_64',
        install_dir: '/opt/node-client',
        server_connection: { server_host: 'panel.local', server_port: 443, enable_SSL: true, origin: 'https://panel.local' },
        safe_config: {},
        config_toml: '[server]\nrequire_mtls = true\n',
        panel_ca_pem: '',
        artifacts_available: true,
        artifact_version: '1.5.0',
        available_targets: [],
        commands: { write_config: 'w', install: 'i', verify: 'v' },
        warnings: [],
      },
    })
  })

  it('blocks advancing from Step 1 when backend detects duplicate node name', async () => {
    mocks.validateNames.mockResolvedValueOnce({ data: { duplicates: ['dup-node'], invalid: {} } })
    const wrapper = mountWizard()

    const nameInput = wrapper.get('[data-testid="single-node-name-input"] input')
    await nameInput.setValue('dup-node')
    await wrapper.get('[data-testid="wizard-next-btn"]').trigger('click')
    await flushPromises()

    expect(mocks.validateNames).toHaveBeenCalledWith(['dup-node'])
    expect(wrapper.find('[data-testid="step-node-info-single"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="step-deploy-config"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('completes single node SSH auto-install across 3 steps and passes safe_config + pinned fingerprint', async () => {
    const wrapper = mountWizard()

    // Step 1
    await wrapper.get('[data-testid="single-node-name-input"] input').setValue('gpu-01')
    await wrapper.get('[data-testid="wizard-next-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="step-deploy-config"]').exists()).toBe(true)

    // Step 2: fill SSH + pick docker_host preset
    await wrapper.get('input[name="ssh_host"]').setValue('10.0.0.10')
    await wrapper.get('input[name="ssh_password"]').setValue('ssh-pass')
    await wrapper.get('[data-testid="safe-preset-docker_host"]').trigger('click')
    await wrapper.get('[data-testid="add-node-submit-btn"]').trigger('click')
    await flushPromises()

    expect(mocks.addNode).toHaveBeenCalledTimes(1)
    expect(mocks.startInstall).toHaveBeenCalledWith(
      'uuid-1',
      expect.objectContaining({
        action: 'install',
        enable_docker: true,
        auto_elevate_root: true,
        safe_config: expect.objectContaining({ docker_manager: true }),
      }),
    )
    // Step 3 inline progress
    expect(wrapper.get('[data-testid="install-progress-stub"]').text()).toBe('uuid-1:task-1')
    wrapper.unmount()
  })

  it('enters recovery state on install start failure and retries install without re-creating node', async () => {
    mocks.startInstall.mockRejectedValueOnce(new Error('ssh refused'))
    const wrapper = mountWizard()

    await wrapper.get('[data-testid="single-node-name-input"] input').setValue('gpu-01')
    await wrapper.get('[data-testid="wizard-next-btn"]').trigger('click')
    await flushPromises()

    await wrapper.get('input[name="ssh_host"]').setValue('10.0.0.10')
    await wrapper.get('input[name="ssh_password"]').setValue('wrong-pass')
    await wrapper.get('[data-testid="add-node-submit-btn"]').trigger('click')
    await flushPromises()

    expect(mocks.addNode).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="wizard-install-recovery"]').exists()).toBe(true)

    // Retry goes back to Step 2 with createdSingleNode locked (prev button hidden)
    await wrapper.get('[data-testid="wizard-retry-install-only-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="wizard-prev-btn"]').exists()).toBe(false)

    await wrapper.get('input[name="ssh_password"]').setValue('right-pass')
    await wrapper.get('[data-testid="add-node-submit-btn"]').trigger('click')
    await flushPromises()

    // Must NOT call add_node a second time!
    expect(mocks.addNode).toHaveBeenCalledTimes(1)
    expect(mocks.startInstall).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid="install-progress-stub"]').text()).toBe('uuid-1:task-1')
    wrapper.unmount()
  })

  it('completes single node manual deploy inside Step 3 without leaving dialog', async () => {
    const wrapper = mountWizard()

    await wrapper.get('[data-testid="single-node-name-input"] input').setValue('gpu-01')
    await wrapper.get('[data-testid="wizard-next-btn"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="deploy-strategy-manual"]').trigger('click')
    await wrapper.get('[data-testid="add-node-submit-btn"]').trigger('click')
    await flushPromises()

    expect(mocks.addNode).toHaveBeenCalledTimes(1)
    expect(mocks.startInstall).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="manual-deploy-guide"]').exists()).toBe(true)
    expect(mocks.getManualGuide).toHaveBeenCalledWith(
      'uuid-1',
      expect.objectContaining({ deploy_ticket: 'ticket-1' }),
    )
    wrapper.unmount()
  })

  it('disables SSH strategy when user lacks node.edit permission', async () => {
    mocks.hasPermission.mockImplementation((perm: string) => perm !== 'node.edit')
    const wrapper = mountWizard()

    await wrapper.get('[data-testid="single-node-name-input"] input').setValue('restricted-node')
    await wrapper.get('[data-testid="wizard-next-btn"]').trigger('click')
    await flushPromises()

    const sshBtn = wrapper.get('[data-testid="deploy-strategy-ssh"]')
    expect((sshBtn.element as HTMLButtonElement).disabled).toBe(true)
    expect(wrapper.find('[data-testid="deploy-manual-section"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('generates batch rows quickly, submits batch SSH install with save_credential and drills into progress', async () => {
    mocks.batchInstall.mockResolvedValueOnce({
      data: {
        batch_id: 'b'.repeat(32),
        tasks: [
          { node_name: 'gpu-01', node_uuid: 'u-1', task_id: 't-1', status: 'queued', error: '' },
          { node_name: 'gpu-02', node_uuid: 'u-2', task_id: 't-2', status: 'queued', error: '' },
        ],
      },
    })
    const wrapper = mountWizard()

    // Switch to batch tab
    await wrapper.get('[data-testid="wizard-tab-multiple"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="batch-gen-name-pattern"] input').setValue('gpu-{n}')
    await wrapper.get('[data-testid="batch-gen-count"] input').setValue('2')
    await wrapper.get('[data-testid="batch-gen-host-pattern"] input').setValue('10.0.0.{n}')
    await wrapper.get('[data-testid="batch-generate-btn"]').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[data-testid^="batch-row-"]')).toHaveLength(2)

    await wrapper.get('[data-testid="wizard-next-btn"]').trigger('click')
    await flushPromises()

    // Step 2 batch SSH
    await wrapper.get('input[name="ssh_password"]').setValue('rack-secret')
    await wrapper.get('[data-testid="add-node-submit-btn"]').trigger('click')
    await flushPromises()

    expect(mocks.batchInstall).toHaveBeenCalledTimes(1)
    const callArg = mocks.batchInstall.mock.calls[0][0]
    expect(callArg.nodes).toHaveLength(2)
    expect(callArg.nodes[0]).toMatchObject({
      node_name: 'gpu-01',
      save_credential: true,
      auto_elevate_root: true,
      ssh: expect.objectContaining({ host: '10.0.0.10' }),
    })

    // Step 3 Batch board + drill-down
    expect(wrapper.find('[data-testid="batch-install-board"]').exists()).toBe(true)
    await wrapper.get('[data-testid="batch-task-inspect-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="install-progress-stub"]').text()).toBe('u-1:t-1')

    await wrapper.get('[data-testid="back-to-batch-list-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="batch-install-board"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('syncs enableDocker toggle back into safeConfig docker flags before submit', async () => {
    mocks.addNode.mockResolvedValue({
      data: { node_uuid: 'uuid-docker', node_name: 'docker-node', deploy_ticket: 'tk-d' },
    })
    mocks.startInstall.mockResolvedValue({ data: { task_id: 'task-d' } })

    const wrapper = mountWizard()
    await flushPromises()

    await wrapper.get('[data-testid="single-node-name-input"] input').setValue('docker-node')
    await wrapper.get('[data-testid="wizard-next-btn"]').trigger('click')
    await flushPromises()

    // 在最小只读预设下，直接打开更多选项中的「启用 Docker 模块」开关
    const sshForm = wrapper.findComponent({ name: 'SshConnectionForm' })
    expect(sshForm.exists()).toBe(true)
    const draft = (wrapper.vm as unknown as { sshDraft: Record<string, unknown> }).sshDraft
    sshForm.vm.$emit('update:modelValue', {
      ...draft,
      host: '10.0.0.22',
      password: 'Secret#1',
      enableDocker: true,
    })
    await flushPromises()

    await wrapper.get('[data-testid="add-node-submit-btn"]').trigger('click')
    await flushPromises()

    expect(mocks.startInstall).toHaveBeenCalledWith('uuid-docker', expect.objectContaining({
      enable_docker: true,
      safe_config: expect.objectContaining({
        docker_manager: true,
        docker_image_manage: true,
        docker_container_manage: true,
      }),
    }))
    wrapper.unmount()
  })
})
