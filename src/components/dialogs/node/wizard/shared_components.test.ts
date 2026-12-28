import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const mocks = vi.hoisted(() => ({
  probeNodeSshApi: vi.fn(),
  getNodeManualGuideApi: vi.fn(),
  getNodeSafeConfigSchemaApi: vi.fn(),
  listAgentReleasesApi: vi.fn(),
  getNodeListApi: vi.fn(),
  listGroups: vi.fn(),
  collectTwoFactor: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/shared/api/node_install', () => ({
  probeNodeSshApi: (...args: unknown[]) => mocks.probeNodeSshApi(...args),
  getNodeManualGuideApi: (...args: unknown[]) => mocks.getNodeManualGuideApi(...args),
  getNodeSafeConfigSchemaApi: (...args: unknown[]) => mocks.getNodeSafeConfigSchemaApi(...args),
}))

vi.mock('@/shared/api/node_group', () => ({
  default: {
    getNodeGroupListApi: (...args: unknown[]) => mocks.listGroups(...args),
  },
}))

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    getNodeListApi: (...args: unknown[]) => mocks.getNodeListApi(...args),
  },
  listAgentReleasesApi: (...args: unknown[]) => mocks.listAgentReleasesApi(...args),
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: () => mocks.collectTwoFactor(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: vi.fn(),
    showError: vi.fn(),
  },
}))

import SafeConfigSelector from '@/components/dialogs/node/wizard/SafeConfigSelector.vue'
import SshConnectionForm from '@/components/dialogs/node/wizard/SshConnectionForm.vue'
import ManualDeployGuide from '@/components/dialogs/node/wizard/ManualDeployGuide.vue'
import StepNodeInfoBatch from '@/components/dialogs/node/wizard/StepNodeInfoBatch.vue'
import StepDeployConfig from '@/components/dialogs/node/wizard/StepDeployConfig.vue'
import { createDefaultSshDraft, type BatchNodeDraft } from '@/components/dialogs/node/wizard/types'
import { createDefaultSafeConfig, detectSafeConfigPreset } from '@/scripts/node/nodeConfig'

const vuetify = createVuetify()

describe('SafeConfigSelector', () => {
  it('applies presets cleanly and keeps custom toggles hidden until custom is clicked', async () => {
    const wrapper = mount(SafeConfigSelector, {
      props: { modelValue: createDefaultSafeConfig() },
      global: { plugins: [vuetify] },
    })

    expect(wrapper.find('[data-testid="safe-config-custom-panel"]').exists()).toBe(false)

    await wrapper.get('[data-testid="safe-preset-docker_host"]').trigger('click')
    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted).toBeTruthy()
    expect((emitted?.[0]?.[0] as Record<string, unknown>).docker_manager).toBe(true)
    expect(wrapper.emitted('preset-change')?.[0]).toEqual(['docker_host'])

    await wrapper.get('[data-testid="safe-preset-custom"]').trigger('click')
    expect(wrapper.find('[data-testid="safe-config-custom-panel"]').exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('SshConnectionForm', () => {
  beforeEach(() => {
    mocks.probeNodeSshApi.mockReset()
    mocks.listAgentReleasesApi.mockReset()
    mocks.listAgentReleasesApi.mockResolvedValue({ data: { releases: [{ version: '1.5.0' }] } })
  })

  it('probes SSH before node creation, pins host_key_sha256 and disables allowUnknownHost', async () => {
    mocks.probeNodeSshApi.mockResolvedValue({
      data: {
        ok: true,
        host: '10.0.0.10',
        port: 22,
        username: 'ubuntu',
        os: 'linux',
        arch: 'x86_64',
        host_key_sha256: 'SHA256:pinned123',
        latency_ms: 14,
        privilege_status: 'sudo_password_required',
        artifact_available: true,
        artifact_version: '1.5.0',
      },
    })

    const draft = {
      ...createDefaultSshDraft(),
      host: '10.0.0.10',
      username: 'ubuntu',
      password: 'secret',
      allowUnknownHost: true,
    }

    const wrapper = mount(SshConnectionForm, {
      props: { modelValue: draft },
      global: { plugins: [vuetify] },
    })

    // Non-root user with autoElevateRoot=true shows optional sudo password field
    expect(wrapper.find('[data-testid="ssh-sudo-password-input"]').exists()).toBe(true)

    await wrapper.get('[data-testid="ssh-probe-btn"]').trigger('click')
    await flushPromises()

    expect(mocks.probeNodeSshApi).toHaveBeenCalledTimes(1)
    const updates = wrapper.emitted('update:modelValue')
    expect(updates).toBeTruthy()
    const latest = updates?.[updates.length - 1]?.[0] as typeof draft
    expect(latest.hostKeySha256).toBe('SHA256:pinned123')
    expect(latest.allowUnknownHost).toBe(false)
    expect(latest.probeResult?.privilege_status).toBe('sudo_password_required')
    wrapper.unmount()
  })

  it('auto-disables provisionSshKey when saveCredential is turned off', async () => {
    const draft = createDefaultSshDraft()
    const wrapper = mount(SshConnectionForm, {
      props: { modelValue: draft },
      global: { plugins: [vuetify] },
    })

    await wrapper.setProps({
      modelValue: { ...draft, saveCredential: false, provisionSshKey: true },
    })
    await flushPromises()

    const updates = wrapper.emitted('update:modelValue')
    expect(updates).toBeTruthy()
    const latest = updates?.[updates.length - 1]?.[0] as typeof draft
    expect(latest.provisionSshKey).toBe(false)
    wrapper.unmount()
  })
})

describe('ManualDeployGuide', () => {
  beforeEach(() => {
    mocks.getNodeManualGuideApi.mockReset()
    mocks.getNodeListApi.mockReset()
    mocks.getNodeListApi.mockResolvedValue({ data: { list: [] } })
  })

  it('fetches backend-rendered manual guide via deployTicket and allows switching target platform', async () => {
    mocks.getNodeManualGuideApi.mockResolvedValue({
      data: {
        node_uuid: 'uuid-1',
        node_name: 'edge-01',
        target_os: 'linux',
        target_arch: 'x86_64',
        install_dir: '/opt/node-client',
        server_connection: { server_host: 'panel.local', server_port: 443, enable_SSL: true, origin: 'https://panel.local' },
        safe_config: createDefaultSafeConfig(),
        config_toml: '[server]\nrequire_mtls = true\n',
        panel_ca_pem: '',
        artifacts_available: true,
        artifact_version: '1.5.0',
        available_targets: [{ os: 'linux', arch: 'x86_64', version: '1.5.0' }],
        commands: {
          write_config: 'sudo install -m 600 ./config.toml /opt/node-client/config.toml',
          install: 'sudo bash /tmp/install.sh',
          verify: 'sudo systemctl status node-client',
        },
        warnings: [],
      },
    })

    const wrapper = mount(ManualDeployGuide, {
      props: {
        nodeUuid: 'uuid-1',
        nodeName: 'edge-01',
        deployTicket: 'ticket-abc',
      },
      global: { plugins: [vuetify] },
    })
    await flushPromises()

    expect(mocks.getNodeManualGuideApi).toHaveBeenCalledWith(
      'uuid-1',
      expect.objectContaining({
        target_os: 'linux',
        target_arch: 'x86_64',
        deploy_ticket: 'ticket-abc',
      }),
    )

    await wrapper.get('[data-testid="manual-platform-windows:x86_64"]').trigger('click')
    await flushPromises()

    expect(mocks.getNodeManualGuideApi).toHaveBeenLastCalledWith(
      'uuid-1',
      expect.objectContaining({
        target_os: 'windows',
        target_arch: 'x86_64',
        deploy_ticket: 'ticket-abc',
      }),
    )
    wrapper.unmount()
  })

  it('does not lock in a failed OTP code and re-prompts cleanly on retry', async () => {
    mocks.getNodeManualGuideApi.mockReset()
    mocks.collectTwoFactor.mockReset()
    mocks.collectTwoFactor.mockResolvedValueOnce('000000').mockResolvedValueOnce('123456')
    mocks.getNodeManualGuideApi
      .mockRejectedValueOnce({ response: { data: { message: '验证码错误' } } })
      .mockResolvedValueOnce({
        data: {
          node_uuid: 'uuid-otp',
          node_name: 'otp-node',
          target_os: 'linux',
          target_arch: 'x86_64',
          install_dir: '/opt/node-client',
          server_connection: { server_host: 'panel.local', server_port: 443, enable_SSL: true, origin: 'https://panel.local' },
          safe_config: {},
          config_toml: 'client_token = "tok"',
          panel_ca_pem: '',
          artifacts_available: true,
          artifact_version: '1.5.0',
          available_targets: [{ os: 'linux', arch: 'x86_64', version: '1.5.0' }],
          commands: { write_config: 'w', install: 'i', verify: 'v' },
          warnings: [],
        },
      })

    const wrapper = mount(ManualDeployGuide, {
      props: {
        nodeUuid: 'uuid-otp',
        nodeName: 'otp-node',
        requireOtp: true,
        canViewCredentials: true,
      },
      global: { plugins: [vuetify] },
    })

    await wrapper.get('[data-testid="manual-load-otp-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="manual-guide-error"]').text()).toContain('验证码错误')

    // 第二次点击重新弹窗收集新 OTP，而不是死循环复发错误旧码
    await wrapper.get('[data-testid="manual-load-otp-btn"]').trigger('click')
    await flushPromises()
    expect(mocks.collectTwoFactor).toHaveBeenCalledTimes(2)
    expect(mocks.getNodeManualGuideApi).toHaveBeenLastCalledWith('uuid-otp', expect.objectContaining({ code: '123456' }))
    wrapper.unmount()
  })
})

describe('SafeConfigSelector backend schema sync & StepNodeInfoBatch Excel edit recovery', () => {
  beforeEach(() => {
    mocks.listGroups.mockResolvedValue({ data: { list: [] } })
    mocks.getNodeSafeConfigSchemaApi.mockResolvedValue({
      data: {
        presets: {
          docker_host: {
            process_list: true,
            file_manager: true,
            file_manager_read: true,
            docker_manager: true,
            docker_image_manage: true,
            docker_container_manage: true,
            execute_command: true,
          },
        },
      },
    })
  })

  it('keeps named preset highlighted and custom accordion collapsed even when backend schema customizes preset flags', async () => {
    const model = createDefaultSafeConfig()
    const wrapper = mount(SafeConfigSelector, {
      props: { modelValue: model },
      global: { plugins: [vuetify] },
    })
    await flushPromises()

    await wrapper.get('[data-testid="safe-preset-docker_host"]').trigger('click')
    const emitted = wrapper.emitted('update:modelValue')?.[0]?.[0] as typeof model
    expect(emitted.docker_manager).toBe(true)
    await wrapper.setProps({ modelValue: emitted })
    await flushPromises()

    expect(wrapper.get('[data-testid="safe-preset-docker_host"]').attributes('aria-checked')).toBe('true')
    expect(wrapper.find('[data-testid="safe-config-custom-panel"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('clears Excel importError when user fixes name in-place while still blocking invalid authRestrictions', async () => {
    const rows: BatchNodeDraft[] = [
      {
        id: 'r-1',
        nodeName: 'dup-node',
        nodeTags: [],
        description: '',
        groupId: null,
        groupName: '',
        authRestrictions: { enable: false, method: 1, value: null },
        sshHost: '',
        sshPort: 22,
        sshUsername: 'root',
        error: '',
        importError: '节点 dup-node 已存在',
      },
      {
        id: 'r-2',
        nodeName: 'bad-ip-node',
        nodeTags: [],
        description: '',
        groupId: null,
        groupName: '',
        authRestrictions: { enable: true, method: 2, value: 'not-an-ip' },
        sshHost: '',
        sshPort: 22,
        sshUsername: 'root',
        error: '',
        importError: 'IP 非法',
      },
    ]

    const wrapper = mount(StepNodeInfoBatch, {
      props: { modelValue: rows },
      global: {
        plugins: [vuetify],
        stubs: {
          SelectNodeGroup: { template: '<div />' },
          UploadFiles: { template: '<div />' },
        },
      },
    })
    await flushPromises()

    const vm = wrapper.vm as unknown as {
      validate: () => boolean
      updateRowName: (row: BatchNodeDraft, val: string) => void
      clearRowAuth: (row: BatchNodeDraft) => void
    }

    // 初始包含 importError，阻断下一步
    expect(vm.validate()).toBe(false)

    // 就地修改第 1 行重名 -> 清除 importError，但第 2 行仍有非法 IP 限制仍应阻断
    vm.updateRowName(rows[0], 'fixed-node')
    expect(rows[0].importError).toBe('')
    expect(vm.validate()).toBe(false)

    // 清除第 2 行非法登录限制 -> 校验通过放行
    vm.clearRowAuth(rows[1])
    expect(vm.validate()).toBe(true)
    wrapper.unmount()
  })

  it('renders a closable error chip when authRestrictions is enabled with empty value so user can unblock Step 1', async () => {
    const rows: BatchNodeDraft[] = [
      {
        id: 'r-empty-auth',
        nodeName: 'empty-auth-node',
        nodeTags: [],
        description: '',
        groupId: null,
        groupName: '',
        authRestrictions: { enable: true, method: 1, value: null },
        sshHost: '',
        sshPort: 22,
        sshUsername: 'root',
        error: '',
      },
    ]

    const wrapper = mount(StepNodeInfoBatch, {
      props: { modelValue: rows },
      global: {
        plugins: [vuetify],
        stubs: {
          SelectNodeGroup: { template: '<div />' },
          UploadFiles: { template: '<div />' },
        },
      },
    })
    await flushPromises()

    const vm = wrapper.vm as unknown as { validate: () => boolean }
    expect(vm.validate()).toBe(false)

    // 空限制值仍渲染可关闭芯片，点击关闭按钮可就地清除限制并放行
    const chip = wrapper.get('[data-testid="batch-row-auth-chip"]')
    expect(chip.text()).toContain('node.validation.authValueRequired')
    const closeBtn = chip.get('.v-chip__close')
    await closeBtn.trigger('click')
    await flushPromises()

    expect(rows[0].authRestrictions.enable).toBe(false)
    expect(vm.validate()).toBe(true)
    wrapper.unmount()
  })

  it('ManualDeployGuide reuses backend-issued session deploy_ticket instead of OTP, rolls back failed platform switch, and exposes inline retry', async () => {
    mocks.getNodeManualGuideApi.mockReset()
    mocks.collectTwoFactor.mockReset()
    mocks.getNodeListApi.mockResolvedValue({ data: { list: [] } })
    mocks.collectTwoFactor.mockResolvedValueOnce('123456')

    const makeGuide = (os: 'linux' | 'windows', ticket?: string) => ({
      data: {
        node_uuid: 'uuid-session',
        node_name: 'session-node',
        target_os: os,
        target_arch: 'x86_64',
        install_dir: os === 'windows' ? 'C:\\TenonNode' : '/opt/node-client',
        server_connection: { server_host: 'panel.local', server_port: 443, enable_SSL: true, origin: 'https://panel.local' },
        safe_config: {},
        config_toml: `client_name = "session-${os}"`,
        panel_ca_pem: '',
        artifacts_available: true,
        artifact_version: '1.5.0',
        available_targets: [{ os: 'linux', arch: 'x86_64', version: '1.5.0' }, { os: 'windows', arch: 'x86_64', version: '1.5.0' }],
        commands: { write_config: `w-${os}`, install: `i-${os}`, verify: `v-${os}` },
        warnings: [],
        ...(ticket ? { deploy_ticket: ticket } : {}),
      },
    })

    mocks.getNodeManualGuideApi
      .mockResolvedValueOnce(makeGuide('linux', 'session-ticket-xyz'))
      .mockResolvedValueOnce(makeGuide('windows', 'session-ticket-xyz'))
      .mockRejectedValueOnce({ response: { status: 200, data: { code: 'OTP_VERIFY_FAILED', message: '票据已过期' } } })
      .mockResolvedValueOnce(makeGuide('windows', 'session-ticket-2'))

    const wrapper = mount(ManualDeployGuide, {
      props: {
        nodeUuid: 'uuid-session',
        nodeName: 'session-node',
        requireOtp: true,
        canViewCredentials: true,
      },
      global: { plugins: [vuetify] },
    })

    // 首次加载使用 OTP，后端返回短期 deploy_ticket
    await wrapper.get('[data-testid="manual-load-otp-btn"]').trigger('click')
    await flushPromises()
    expect(mocks.collectTwoFactor).toHaveBeenCalledTimes(1)
    expect(mocks.getNodeManualGuideApi).toHaveBeenNthCalledWith(1, 'uuid-session', expect.objectContaining({ code: '123456' }))

    // 切换到 Windows 使用 deploy_ticket 而非重放明文 OTP
    await wrapper.get('[data-testid="manual-platform-windows:x86_64"]').trigger('click')
    await flushPromises()
    expect(mocks.collectTwoFactor).toHaveBeenCalledTimes(1)
    const secondPayload = mocks.getNodeManualGuideApi.mock.calls[1][1] as Record<string, unknown>
    expect(secondPayload.deploy_ticket).toBe('session-ticket-xyz')
    expect(secondPayload.code).toBeUndefined()
    expect(wrapper.get('[data-testid="manual-platform-windows:x86_64"]').classes()).toContain('manual-guide__plat-btn--active')

    // 若后续切换平台失败，平台高亮回退为已展示的 Windows 且展示可点击的内联重试按钮
    await wrapper.get('[data-testid="manual-platform-linux:x86_64"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="manual-platform-windows:x86_64"]').classes()).toContain('manual-guide__plat-btn--active')
    expect(wrapper.get('[data-testid="manual-guide-error"]').text()).toContain('票据已过期')

    mocks.collectTwoFactor.mockResolvedValueOnce('654321')
    await wrapper.get('[data-testid="manual-retry-btn"]').trigger('click')
    await flushPromises()
    expect(mocks.collectTwoFactor).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="manual-guide-error"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('StepDeployConfig enabling enableDocker sets all 5 docker_host flags without jumping to custom preset', async () => {
    mocks.getNodeSafeConfigSchemaApi.mockResolvedValue({ data: { presets: {} } })
    mocks.listAgentReleasesApi.mockResolvedValue({ data: { releases: [] } })

    const safeConfig = createDefaultSafeConfig()
    const sshDraft = createDefaultSshDraft()
    const wrapper = mount(StepDeployConfig, {
      props: {
        mode: 'Single',
        strategy: 'ssh',
        sshDraft,
        safeConfig,
        manualPlatform: 'linux:x86_64',
        singleNodeName: 'docker-node',
        batchRows: [],
        canRemoteInstall: true,
      },
      global: { plugins: [vuetify] },
    })
    await flushPromises()

    const vm = wrapper.vm as unknown as { handleSshDraftUpdate: (next: typeof sshDraft) => void }
    vm.handleSshDraftUpdate({ ...sshDraft, enableDocker: true })
    await flushPromises()

    const emittedSafe = wrapper.emitted('update:safeConfig')?.at(-1)?.[0] as typeof safeConfig
    expect(emittedSafe.docker_manager).toBe(true)
    expect(emittedSafe.docker_image_manage).toBe(true)
    expect(emittedSafe.docker_container_manage).toBe(true)
    expect(emittedSafe.docker_network_manage).toBe(true)
    expect(emittedSafe.docker_volume_manage).toBe(true)
    expect(detectSafeConfigPreset(emittedSafe)).toBe('docker_host')

    await wrapper.setProps({ safeConfig: emittedSafe, sshDraft: { ...sshDraft, enableDocker: true } })
    await flushPromises()
    expect(wrapper.get('[data-testid="safe-preset-docker_host"]').attributes('aria-checked')).toBe('true')
    expect(wrapper.find('[data-testid="safe-config-custom-panel"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('ManualDeployGuide falls back to OTP when props.deployTicket expires instead of looping the stale ticket', async () => {
    mocks.getNodeManualGuideApi.mockReset()
    mocks.collectTwoFactor.mockReset()
    mocks.getNodeListApi.mockResolvedValue({ data: { list: [] } })

    const guideData = {
      node_uuid: 'uuid-exp',
      node_name: 'exp-node',
      target_os: 'linux' as const,
      target_arch: 'x86_64' as const,
      install_dir: '/opt/node-client',
      server_connection: { server_host: 'panel.local', server_port: 443, enable_SSL: true, origin: 'https://panel.local' },
      safe_config: {},
      config_toml: 'client_name = "exp"',
      panel_ca_pem: '',
      artifacts_available: true,
      artifact_version: '1.5.0',
      available_targets: [{ os: 'linux', arch: 'x86_64', version: '1.5.0' }],
      commands: { write_config: 'w', install: 'i', verify: 'v' },
      warnings: [],
    }

    mocks.getNodeManualGuideApi
      .mockResolvedValueOnce({ data: guideData })
      .mockRejectedValueOnce({ response: { status: 403, data: { message: '票据已失效' } } })
      .mockResolvedValueOnce({ data: { ...guideData, target_os: 'windows', deploy_ticket: 'fresh-ticket-9' } })

    const wrapper = mount(ManualDeployGuide, {
      props: {
        nodeUuid: 'uuid-exp',
        nodeName: 'exp-node',
        deployTicket: 'initial-expired-ticket',
        canViewCredentials: true,
      },
      global: { plugins: [vuetify] },
    })
    await flushPromises()
    expect(mocks.getNodeManualGuideApi).toHaveBeenNthCalledWith(1, 'uuid-exp', expect.objectContaining({
      deploy_ticket: 'initial-expired-ticket',
    }))

    // 切平台时初始 props.deployTicket 失效
    await wrapper.get('[data-testid="manual-platform-windows:x86_64"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="manual-guide-error"]').text()).toContain('票据已失效')

    // 点击重试后不再重发过期 props.deployTicket，而是回退至 OTP 并续签 sessionDeployTicket
    mocks.collectTwoFactor.mockResolvedValueOnce('987654')
    await wrapper.get('[data-testid="manual-retry-btn"]').trigger('click')
    await flushPromises()
    expect(mocks.collectTwoFactor).toHaveBeenCalledTimes(1)
    const retryPayload = mocks.getNodeManualGuideApi.mock.calls[2][1] as Record<string, unknown>
    expect(retryPayload.code).toBe('987654')
    expect(retryPayload.deploy_ticket).toBeUndefined()
    wrapper.unmount()
  })

  it('ManualDeployGuide preserves deploy_ticket on transient 502 / INVALID_PARAMS for create-only users and ignores stale out-of-order responses', async () => {
    mocks.getNodeManualGuideApi.mockReset()
    mocks.collectTwoFactor.mockReset()
    mocks.getNodeListApi.mockResolvedValue({ data: { list: [] } })

    const makeGuide = (os: 'linux' | 'windows', arch: 'x86_64' | 'aarch64' = 'x86_64') => ({
      data: {
        node_uuid: 'uuid-race',
        node_name: 'race-node',
        target_os: os,
        target_arch: arch,
        install_dir: '/opt/node-client',
        server_connection: { server_host: 'panel.local', server_port: 443, enable_SSL: true, origin: 'https://panel.local' },
        safe_config: {},
        config_toml: `client_name = "${os}-${arch}"`,
        panel_ca_pem: '',
        artifacts_available: true,
        artifact_version: '1.5.0',
        available_targets: [
          { os: 'linux', arch: 'x86_64', version: '1.5.0' },
          { os: 'linux', arch: 'aarch64', version: '1.5.0' },
          { os: 'windows', arch: 'x86_64', version: '1.5.0' },
        ],
        commands: { write_config: `w-${os}-${arch}`, install: `i-${os}-${arch}`, verify: `v-${os}-${arch}` },
        warnings: [],
      },
    })

    // 1. 初次加载遇 502 瞬时失败，不应作废 deploy_ticket，仅 node.create 用户（canViewCredentials=false）仍可点重试恢复
    mocks.getNodeManualGuideApi
      .mockRejectedValueOnce({ response: { status: 502, data: { message: '网关超时' } } })
      .mockResolvedValueOnce(makeGuide('linux', 'x86_64'))

    const wrapper = mount(ManualDeployGuide, {
      props: {
        nodeUuid: 'uuid-race',
        nodeName: 'race-node',
        deployTicket: 'valid-10m-ticket',
        canViewCredentials: false,
      },
      global: { plugins: [vuetify] },
    })
    await flushPromises()
    expect(wrapper.get('[data-testid="manual-guide-error"]').text()).toContain('网关超时')
    expect(wrapper.find('[data-testid="manual-retry-btn"]').exists()).toBe(true)

    await wrapper.get('[data-testid="manual-retry-btn"]').trigger('click')
    await flushPromises()
    expect(mocks.getNodeManualGuideApi).toHaveBeenNthCalledWith(2, 'uuid-race', expect.objectContaining({
      deploy_ticket: 'valid-10m-ticket',
    }))
    expect(wrapper.find('[data-testid="manual-guide-error"]').exists()).toBe(false)

    // 2. 连续快速切平台：先点 linux:aarch64（慢请求），再点 windows:x86_64（快请求）；旧响应晚到不得覆写最新 Windows 结果
    let resolveSlowArm!: (val: unknown) => void
    const slowArmPromise = new Promise((resolve) => { resolveSlowArm = resolve })
    mocks.getNodeManualGuideApi
      .mockReturnValueOnce(slowArmPromise)
      .mockResolvedValueOnce(makeGuide('windows', 'x86_64'))

    await wrapper.get('[data-testid="manual-platform-linux:aarch64"]').trigger('click')
    await wrapper.get('[data-testid="manual-platform-windows:x86_64"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="manual-platform-windows:x86_64"]').classes()).toContain('manual-guide__plat-btn--active')
    expect(wrapper.text()).toContain('i-windows-x86_64')

    // 旧请求晚到，必须被 fetchSeq 丢弃
    resolveSlowArm(makeGuide('linux', 'aarch64'))
    await flushPromises()
    expect(wrapper.get('[data-testid="manual-platform-windows:x86_64"]').classes()).toContain('manual-guide__plat-btn--active')
    expect(wrapper.text()).toContain('i-windows-x86_64')
    expect(wrapper.text()).not.toContain('i-linux-aarch64')
    wrapper.unmount()
  })
})
