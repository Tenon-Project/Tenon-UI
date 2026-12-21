import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import SingleMode from './single_mode.vue'

const mocks = vi.hoisted(() => ({
  addNode: vi.fn(),
  startInstall: vi.fn(),
  collectTwoFactor: vi.fn(),
  showWarning: vi.fn(),
  showError: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

vi.mock('@/scripts/utils/validate', () => ({
  default: {
    validateSubnetMask: vi.fn(() => true),
    // 联动逻辑依赖「是否为 IP」判定，mock 需与真实校验行为一致
    validateIpAddress: vi.fn((value: unknown) =>
      /^(\d{1,3}\.){3}\d{1,3}$/.test(String(value ?? ''))
        && String(value ?? '').split('.').every((part: string) => Number(part) <= 255),
    ),
    validate_MAC: vi.fn(() => true),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: (...args: unknown[]) => mocks.showError(...args),
    showWarning: (...args: unknown[]) => mocks.showWarning(...args),
  },
}))

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    add_node: (...args: unknown[]) => mocks.addNode(...args),
  },
}))

vi.mock('@/shared/api/node_install', () => ({
  startNodeInstallApi: (...args: unknown[]) => mocks.startInstall(...args),
}))

vi.mock('@/shared/two-factor/operationGate', () => ({
  collectOperationTwoFactorCode: () => mocks.collectTwoFactor(),
}))

const stubs = {
  InputTag: { template: '<div data-testid="input-tag-stub" />' },
  SelectNodeGroup: { template: '<div data-testid="select-node-group-stub" />' },
  SelectAuthRestrictionsMethod: { template: '<div data-testid="select-auth-method-stub" />' },
  'v-alert': { template: '<div><slot /></div>' },
  'v-col': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<i />' },
  'v-progress-linear': { template: '<div />' },
  'v-row': { template: '<div><slot /></div>' },
  'v-select': { template: '<div />' },
  'v-switch': { template: '<div />' },
  'v-text-field': { template: '<input />' },
  'v-textarea': { template: '<textarea />' },
}

function mountForm() {
  return mount(SingleMode, {
    global: {
      mocks: {
        $t: (key: string) => key,
      },
      stubs,
    },
  })
}

function fillInstallForm(wrapper: ReturnType<typeof mountForm>): void {
  const vm = wrapper.vm as unknown as {
    nodeName: string
    autoInstall: boolean
    installForm: {
      sshHost: string
      sshPort: number
      sshUsername: string
      sshPassword: string
    }
  }
  vm.nodeName = 'new-node'
  vm.autoInstall = true
  vm.installForm.sshHost = '192.168.100.10'
  vm.installForm.sshPort = 22
  vm.installForm.sshUsername = 'root'
  vm.installForm.sshPassword = 'secret'
}

describe('single node create mode', () => {
  beforeEach(() => {
    mocks.addNode.mockReset()
    mocks.startInstall.mockReset()
    mocks.collectTwoFactor.mockReset()
    mocks.showWarning.mockReset()
    mocks.showError.mockReset()
    mocks.addNode.mockResolvedValue({
      data: { node_uuid: 'node-1', node_name: 'node', token: 'token', server_host: 'http://panel' },
    })
    mocks.startInstall.mockResolvedValue({ data: { task_id: 'task-1' } })
  })

  it('reads auto-install task id from the current response payload only', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/dialogs/node/create/single_mode.vue'), 'utf8')

    expect(source).toContain('installRes.data?.task_id')
    expect(source).not.toContain('installRes.data?.data?.task_id')
  })

  it('shows remote auto-install as a continuous form without nested cards', async () => {
    const wrapper = mountForm()

    ;(wrapper.vm as any).autoInstall = true
    await nextTick()

    expect(wrapper.find('[data-testid="single-node-install-shell"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="single-node-install-ssh-group"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="single-node-install-advanced-group"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="single-node-install-security-group"]').exists()).toBe(false)
    expect(wrapper.find('.single-node-install__group').exists()).toBe(false)
  })

  it('keeps the 2FA code out of the inline install form', async () => {
    const wrapper = mountForm()
    ;(wrapper.vm as any).autoInstall = true
    await nextTick()

    expect(wrapper.text()).not.toContain('common.feedback.verifyCode')
  })

  it('submits auto-install without a two-factor code when the account has none bound', async () => {
    mocks.collectTwoFactor.mockResolvedValue('')
    const wrapper = mountForm()
    fillInstallForm(wrapper)

    await (wrapper.vm as any).submit()
    await flushPromises()

    expect(mocks.collectTwoFactor).toHaveBeenCalledTimes(1)
    expect(mocks.startInstall).toHaveBeenCalledWith('node-1', expect.objectContaining({
      action: 'install',
      code: '',
      enable_docker: false,
    }))
  })

  it('sends the modal two-factor code when the account requires it', async () => {
    mocks.collectTwoFactor.mockResolvedValue('123456')
    const wrapper = mountForm()
    fillInstallForm(wrapper)

    await (wrapper.vm as any).submit()
    await flushPromises()

    expect(mocks.startInstall).toHaveBeenCalledWith('node-1', expect.objectContaining({
      code: '123456',
    }))
  })

  it('does not create or install the node when the two-factor prompt is dismissed', async () => {
    mocks.collectTwoFactor.mockResolvedValue(null)
    const wrapper = mountForm()
    fillInstallForm(wrapper)

    await (wrapper.vm as any).submit()
    await flushPromises()

    expect(mocks.addNode).not.toHaveBeenCalled()
    expect(mocks.startInstall).not.toHaveBeenCalled()
    expect(wrapper.emitted('error')).toBeUndefined()
  })

  describe('node IP linkage between allowed-IP and SSH host', () => {
    it('syncs the SSH host into the allowed-IP field when restriction is enabled', async () => {
      const wrapper = mountForm()
      const vm = wrapper.vm as any
      vm.authRestrictions.enable = true
      vm.authRestrictions.method = 2
      vm.installForm.sshHost = '192.168.100.10'
      await flushPromises()
      expect(vm.authRestrictions.value).toBe('192.168.100.10')
    })

    it('syncs the allowed-IP value into the SSH host when the host is empty', async () => {
      const wrapper = mountForm()
      const vm = wrapper.vm as any
      vm.authRestrictions.enable = true
      vm.authRestrictions.method = 2
      vm.authRestrictions.value = '192.168.100.10'
      await flushPromises()
      expect(vm.installForm.sshHost).toBe('192.168.100.10')
    })

    it('fills the empty allowed-IP value from the SSH host when restriction is enabled', async () => {
      const wrapper = mountForm()
      const vm = wrapper.vm as any
      vm.installForm.sshHost = '192.168.100.10'
      vm.authRestrictions.enable = true
      vm.authRestrictions.method = 2
      await flushPromises()
      expect(vm.authRestrictions.value).toBe('192.168.100.10')
    })

    it('does not sync while the restriction method is subnet', async () => {
      const wrapper = mountForm()
      const vm = wrapper.vm as any
      vm.authRestrictions.enable = true
      vm.authRestrictions.method = 1
      vm.installForm.sshHost = '192.168.100.10'
      await flushPromises()
      expect(vm.authRestrictions.value).toBeNull()
    })

    it('keeps the two fields in sync once linked', async () => {
      const wrapper = mountForm()
      const vm = wrapper.vm as any
      vm.authRestrictions.enable = true
      vm.authRestrictions.method = 2
      vm.installForm.sshHost = '192.168.100.10'
      await flushPromises()
      expect(vm.authRestrictions.value).toBe('192.168.100.10')
      vm.installForm.sshHost = '192.168.100.11'
      await flushPromises()
      expect(vm.authRestrictions.value).toBe('192.168.100.11')
    })

    it('does not overwrite a non-IP host such as a hostname', async () => {
      const wrapper = mountForm()
      const vm = wrapper.vm as any
      vm.authRestrictions.enable = true
      vm.authRestrictions.method = 2
      vm.installForm.sshHost = 'node1.example.com'
      await flushPromises()
      expect(vm.authRestrictions.value).toBeNull()
      vm.authRestrictions.value = '192.168.100.10'
      await flushPromises()
      expect(vm.installForm.sshHost).toBe('node1.example.com')
    })

    it('does not write into the allowed-IP field once the two fields hold different IPs', async () => {
      const wrapper = mountForm()
      const vm = wrapper.vm as any
      vm.authRestrictions.enable = true
      vm.authRestrictions.method = 2
      vm.installForm.sshHost = '192.168.100.10'
      await flushPromises()
      expect(vm.authRestrictions.value).toBe('192.168.100.10')
      // 模拟逐字符输入经过非 IP 中间值，使两处落到不同值（视为手动修改）
      vm.installForm.sshHost = '192.168'
      await flushPromises()
      vm.installForm.sshHost = '192.168.100.55'
      await flushPromises()
      expect(vm.installForm.sshHost).toBe('192.168.100.55')
      expect(vm.authRestrictions.value).toBe('192.168.100.10')
      vm.installForm.sshHost = '192.168.100.66'
      await flushPromises()
      expect(vm.authRestrictions.value).toBe('192.168.100.10')
    })

    it('does not write into the SSH host once the two fields hold different IPs', async () => {
      const wrapper = mountForm()
      const vm = wrapper.vm as any
      vm.authRestrictions.enable = true
      vm.authRestrictions.method = 2
      vm.installForm.sshHost = '192.168.100.10'
      await flushPromises()
      vm.installForm.sshHost = '192.168'
      await flushPromises()
      vm.installForm.sshHost = '192.168.100.55'
      await flushPromises()
      expect(vm.authRestrictions.value).toBe('192.168.100.10')
      vm.authRestrictions.value = '10.1.1.1'
      await flushPromises()
      expect(vm.installForm.sshHost).toBe('192.168.100.55')
    })
  })

  describe('auto-elevate to root option', () => {
    it('defaults to true and is sent in the install payload', async () => {
      mocks.collectTwoFactor.mockResolvedValue('')
      const wrapper = mountForm()
      fillInstallForm(wrapper)

      await (wrapper.vm as any).submit()
      await flushPromises()

      expect(mocks.startInstall).toHaveBeenCalledWith('node-1', expect.objectContaining({
        auto_elevate_root: true,
      }))
    })

    it('follows the toggle when turned off', async () => {
      mocks.collectTwoFactor.mockResolvedValue('')
      const wrapper = mountForm()
      ;(wrapper.vm as any).installForm.autoElevate = false
      fillInstallForm(wrapper)

      await (wrapper.vm as any).submit()
      await flushPromises()

      expect(mocks.startInstall).toHaveBeenCalledWith('node-1', expect.objectContaining({
        auto_elevate_root: false,
      }))
    })
  })

  it('guards against concurrent double submit while already submitting', async () => {
    mocks.collectTwoFactor.mockResolvedValue('')
    let resolveAdd!: (val: unknown) => void
    mocks.addNode.mockImplementationOnce(() => new Promise((resolve) => { resolveAdd = resolve }))
    const wrapper = mountForm()
    ;(wrapper.vm as any).nodeName = 'dup-node'

    const first = (wrapper.vm as any).submit()
    const second = await (wrapper.vm as any).submit()
    expect(second).toBe(false)
    expect(mocks.addNode).toHaveBeenCalledTimes(1)

    resolveAdd({ data: { node_uuid: 'node-dup', node_name: 'dup-node', token: 'tok', server_host: 'http://panel' } })
    await first
  })

  it('shows warning and emits created-refresh when add_node succeeds but startNodeInstallApi fails', async () => {
    mocks.collectTwoFactor.mockResolvedValue('')
    mocks.startInstall.mockRejectedValueOnce(new Error('ssh refused'))
    const wrapper = mountForm()
    fillInstallForm(wrapper)

    const ok = await (wrapper.vm as any).submit()
    await flushPromises()

    expect(ok).toBe(false)
    expect(mocks.showWarning).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('created-refresh')).toEqual([[{ node_uuid: 'node-1', node_name: 'node' }]])
    expect(wrapper.emitted('error')).toHaveLength(1)
  })
})
