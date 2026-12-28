import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const mocks = vi.hoisted(() => ({
  probeNodeSshApi: vi.fn(),
  getNodeManualGuideApi: vi.fn(),
  listAgentReleasesApi: vi.fn(),
  getNodeListApi: vi.fn(),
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
  getNodeSafeConfigSchemaApi: vi.fn().mockResolvedValue({ data: { presets: {} } }),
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
import { createDefaultSshDraft } from '@/components/dialogs/node/wizard/types'
import { createDefaultSafeConfig } from '@/scripts/node/nodeConfig'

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
