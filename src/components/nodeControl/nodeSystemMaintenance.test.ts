import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import zhCN from '@/i18n/locales/zh-CN'

const api = vi.hoisted(() => ({
  getNodeSystemMaintenanceProfileApi: vi.fn(),
  listNodeSystemMaintenanceOperationsApi: vi.fn(),
  getNodeSystemMaintenanceOperationApi: vi.fn(),
  preflightNodeSystemMaintenanceApi: vi.fn(),
  createNodeSystemMaintenanceOperationApi: vi.fn(),
  confirmNodeSystemMaintenanceOperationApi: vi.fn(),
  cancelNodeSystemMaintenanceOperationApi: vi.fn(),
  getNodeMaintenanceModeApi: vi.fn(),
  enterNodeMaintenanceModeApi: vi.fn(),
  exitNodeMaintenanceModeApi: vi.fn(),
  extendNodeMaintenanceModeApi: vi.fn(),
}))
const session = vi.hoisted(() => ({ hasPermission: vi.fn() }))
const dialogMocks = vi.hoisted(() => ({ confirm: vi.fn() }))

vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
vi.mock('@/scripts/utils/dialogs', () => ({ default: { confirm: (...args: any[]) => dialogMocks.confirm(...args) } }))
vi.mock('@/shared/session/user', () => session)
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))

import NodeSystemMaintenance from './nodeSystemMaintenance.vue'

const testI18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: 'zh-CN',
  fallbackLocale: 'zh-CN',
  messages: { 'zh-CN': zhCN },
})

const stubs = {
  VBtn: {
    props: ['disabled'],
    template: '<button :data-testid="$attrs[\'data-testid\']" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  VAlert: { template: '<div><slot /></div>' },
  VCard: { template: '<section :data-testid="$attrs[\'data-testid\']"><slot /></section>' },
  VCardText: { template: '<div><slot /></div>' },
  VCardTitle: { template: '<h3><slot /></h3>' },
  VDialog: { template: '<div><slot /></div>' },
  VCardActions: { template: '<div><slot /></div>' },
  VSpacer: true,
  VIcon: true,
  VSelect: true,
  VTextField: true,
  VChip: { template: '<span><slot /></span>' },
  VCheckbox: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  VTable: { template: '<table :data-testid="$attrs[\'data-testid\']"><slot /></table>' },
  VTabs: { template: '<div><slot /></div>' },
  VTab: { template: '<button><slot /></button>' },
  VWindow: { template: '<div><slot /></div>' },
  VWindowItem: { template: '<div><slot /></div>' },
  VList: { template: '<div><slot /></div>' },
  VListItem: { props: ['title', 'subtitle'], template: '<div>{{ title }} {{ subtitle }}<slot /></div>' },
  NodeMaintenancePreviewPanel: true,
  NodeMaintenanceProtectionRules: true,
  NodeOfflineBanner: {
    props: ['online'],
    template: '<div v-if="!online" data-testid="offline-banner-stub">当前节点已离线</div>',
  },
}

const globalOptions = {
  plugins: [testI18n],
  stubs,
  directives: { permission: () => undefined },
}

describe('nodeSystemMaintenance', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    session.hasPermission.mockReturnValue(true)
    dialogMocks.confirm.mockResolvedValue(true)
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({
      data: {
        data: {
          support_state: 'supported',
          system_maintenance_enabled: true,
          enabled_features: { docker_manager: true, node_upgrade: true },
          os_family: 'linux',
          pretty_name: 'Ubuntu 22.04.5 LTS',
          product_name: 'Ubuntu',
          version: '22.04.5 LTS',
          package_manager: 'apt-get',
          capabilities: ['check_system_updates', 'refresh_package_metadata', 'upgrade_packages', 'upgrade_all_packages'],
        },
      },
    })
    api.listNodeSystemMaintenanceOperationsApi.mockResolvedValue({ data: { data: [] } })
    api.getNodeMaintenanceModeApi.mockResolvedValue({ data: { data: { status: 'none' } } })
    api.preflightNodeSystemMaintenanceApi.mockResolvedValue({ data: { data: { ok: true, blockers: [] } } })
    api.createNodeSystemMaintenanceOperationApi.mockResolvedValue({ data: { data: { operation_id: 'op-new', operation: 'check_system_updates', status: 'pending' } } })
  })

  it('deduplicates OS version when pretty_name already includes version', async () => {
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    expect(wrapper.find('[data-testid="maintenance-system-name"]').text()).toBe('Ubuntu 22.04.5 LTS')
  })

  it('formats active maintenance window remaining duration without placeholder leaks', async () => {
    const futureIso = new Date(Date.now() + 90 * 60 * 1000).toISOString()
    api.getNodeMaintenanceModeApi.mockResolvedValue({
      data: {
        data: { window_id: 'w-1', status: 'active', reason: 'patching', expires_at: futureIso },
      },
    })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    const remainingText = wrapper.find('[data-testid="maintenance-remaining"]').text()
    expect(remainingText).toContain('剩余')
    expect(remainingText).not.toContain('{duration}')
  })

  it.each([
    ['linux', 'root', true, 'root（root：是）'],
    ['linux', 'runner', false, 'runner（root：否）'],
    ['macos', 'root', true, 'root（root：是）'],
    ['windows', 'SYSTEM', true, 'SYSTEM（管理员：是）'],
    ['windows', 'runner', false, 'runner（管理员：否）'],
  ])('shows the account and platform privilege for %s/%s', async (os_family, execution_identity, elevated, expected) => {
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({
      data: {
        data: { support_state: 'supported', os_family, execution_identity, elevated, capabilities: [] },
      },
    })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    expect(wrapper.text()).toContain(expected)
    expect(wrapper.text()).not.toContain('已提权')
    wrapper.unmount()
  })

  it('shows non-blocking offline banner and preserves read-only maintenance history without calling profile API', async () => {
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: false }, global: globalOptions })
    await flushPromises()
    expect(wrapper.text()).toContain('当前节点已离线')
    expect(api.getNodeSystemMaintenanceProfileApi).not.toHaveBeenCalled()
    expect(api.listNodeSystemMaintenanceOperationsApi).toHaveBeenCalledWith('node-1')
  })

  it('explains unsupported profiles without exposing controlled actions', async () => {
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({ data: { data: { support_state: 'unrecognized', capabilities: [] } } })
    const wrapper = mount(NodeSystemMaintenance, {
      props: { nodeUuid: 'node-1', online: true },
      global: globalOptions,
    })
    await flushPromises()
    expect(wrapper.text()).toContain('节点尚未上报受支持的系统维护能力。')
    expect(wrapper.find('[data-testid="controlled-maintenance"]').exists()).toBe(false)
  })

  it('runs check updates and refresh metadata directly in one click without manual preflight', async () => {
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()

    await wrapper.find('[data-testid="maint-check-updates"]').trigger('click')
    await flushPromises()
    expect(api.preflightNodeSystemMaintenanceApi).not.toHaveBeenCalled()
    expect(api.createNodeSystemMaintenanceOperationApi).toHaveBeenCalledWith('node-1', expect.objectContaining({
      operation: 'check_system_updates',
    }))

    await wrapper.find('[data-testid="maint-refresh-metadata"]').trigger('click')
    await flushPromises()
    expect(api.createNodeSystemMaintenanceOperationApi).toHaveBeenLastCalledWith('node-1', expect.objectContaining({
      operation: 'refresh_package_metadata',
    }))
  })

  it('parses apt upgradable packages and upgrades selected packages on Linux in one click', async () => {
    api.listNodeSystemMaintenanceOperationsApi.mockResolvedValue({
      data: {
        data: [{
          operation_id: 'chk-1',
          operation: 'check_system_updates',
          status: 'succeeded',
          result: {
            result: {
              updates: [
                { id: 'openssl', title: 'Inst openssl [3.0.2-0ubuntu1.15] (3.0.2-0ubuntu1.18 Ubuntu:22.04/jammy-updates [amd64])', categories: ['package'] },
                { id: 'curl', title: 'Inst curl [7.81.0-1] (7.81.0-2 Ubuntu:22.04/jammy-updates [amd64])', categories: ['package'] },
              ],
            },
          },
        }],
      },
    })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()

    const table = wrapper.find('[data-testid="upgradable-packages-table"]')
    expect(table.exists()).toBe(true)
    expect(table.text()).toContain('openssl')
    expect(table.text()).toContain('3.0.2-0ubuntu1.15')
    expect(table.text()).toContain('3.0.2-0ubuntu1.18')

    // Select openssl and click Upgrade Selected
    ;(wrapper.vm as any).selectedUpdateIds = ['openssl']
    await wrapper.vm.$nextTick()
    await wrapper.find('[data-testid="maint-upgrade-selected"]').trigger('click')
    await flushPromises()

    expect(api.preflightNodeSystemMaintenanceApi).toHaveBeenCalledWith('node-1', expect.objectContaining({
      operation: 'upgrade_packages',
      packages: ['openssl'],
    }))
    expect(dialogMocks.confirm).toHaveBeenCalled()
    expect(api.createNodeSystemMaintenanceOperationApi).toHaveBeenLastCalledWith('node-1', expect.objectContaining({
      operation: 'upgrade_packages',
      packages: ['openssl'],
    }))
  })

  it('runs upgrade all automatically through preflight + confirmation + submit', async () => {
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()

    await wrapper.find('[data-testid="maint-upgrade-all"]').trigger('click')
    await flushPromises()

    expect(api.preflightNodeSystemMaintenanceApi).toHaveBeenCalledWith('node-1', expect.objectContaining({
      operation: 'upgrade_all_packages',
    }))
    expect(dialogMocks.confirm).toHaveBeenCalled()
    expect(api.createNodeSystemMaintenanceOperationApi).toHaveBeenCalledWith('node-1', expect.objectContaining({
      operation: 'upgrade_all_packages',
    }))
  })

  it('routes selected Homebrew updates to upgrade_packages with cask kind', async () => {
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({
      data: {
        data: {
          support_state: 'supported',
          system_maintenance_enabled: true,
          os_family: 'macos',
          package_manager: 'brew',
          capabilities: ['check_package_updates', 'upgrade_packages'],
        },
      },
    })
    api.listNodeSystemMaintenanceOperationsApi.mockResolvedValue({
      data: {
        data: [{
          operation_id: 'brew-chk-1',
          operation: 'check_package_updates',
          status: 'succeeded',
          result: {
            result: {
              updates: [{ id: 'visual-studio-code', title: 'Visual Studio Code', categories: ['homebrew', 'cask'] }],
            },
          },
        }],
      },
    })

    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    ;(wrapper.vm as any).selectedUpdateIds = ['visual-studio-code']
    await wrapper.vm.$nextTick()

    await wrapper.find('[data-testid="maint-upgrade-selected"]').trigger('click')
    await flushPromises()

    expect(api.createNodeSystemMaintenanceOperationApi).toHaveBeenCalledWith('node-1', expect.objectContaining({
      operation: 'upgrade_packages',
      packages: ['visual-studio-code'],
      package_kind: 'cask',
    }))
  })

  it('hides disabled operations while retaining existing update history', async () => {
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({
      data: {
        data: {
          support_state: 'supported',
          system_maintenance_enabled: false,
          enabled_features: { docker_manager: false, node_upgrade: false },
          capabilities: ['check_system_updates'],
        },
      },
    })
    api.listNodeSystemMaintenanceOperationsApi.mockResolvedValue({
      data: { data: [{ operation_id: 'old-1', operation: 'check_system_updates', status: 'succeeded' }] },
    })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    expect(wrapper.find('[data-testid="controlled-maintenance"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('更新记录')
    expect(wrapper.text()).toContain('检查系统更新')
    await (wrapper.vm as any).checkUpdates()
    expect(api.createNodeSystemMaintenanceOperationApi).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('deduplicates Ubuntu LTS version prefix in systemDisplayName', async () => {
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({
      data: {
        data: {
          support_state: 'supported',
          system_maintenance_enabled: true,
          pretty_name: 'Ubuntu 22.04.5 LTS',
          version: '22.04.5 LTS (Jammy Jellyfish)',
          package_manager: 'apt-get',
          capabilities: ['check_system_updates'],
        },
      },
    })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    expect(wrapper.text()).toContain('Ubuntu 22.04.5 LTS (Jammy Jellyfish)')
    expect(wrapper.text()).not.toContain('22.04.5 LTS 22.04.5 LTS')
    wrapper.unmount()
  })

  it('does not mount protected panels or call maintenance APIs without their view permission', async () => {
    session.hasPermission.mockReturnValue(false)
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    expect(api.getNodeSystemMaintenanceProfileApi).not.toHaveBeenCalled()
    expect(api.listNodeSystemMaintenanceOperationsApi).not.toHaveBeenCalled()
    expect(api.getNodeMaintenanceModeApi).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('节点维护模式')
  })

  it('extends an active maintenance window with the fixed duration DTO', async () => {
    api.getNodeMaintenanceModeApi.mockResolvedValue({
      data: {
        data: {
          window_id: 'window-1', status: 'active', drain_status: 'drained', reason: 'patch', expires_at: '2026-07-16T02:00:00Z',
        },
      },
    })
    api.extendNodeMaintenanceModeApi.mockResolvedValue({ data: { data: { status: 'active' } } })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    const vm = wrapper.vm as unknown as { maintenanceExtensionDuration: number; extendMaintenanceMode: () => Promise<void> }
    vm.maintenanceExtensionDuration = 90
    await vm.extendMaintenanceMode()
    expect(api.extendNodeMaintenanceModeApi).toHaveBeenCalledWith('node-1', 'window-1', { duration_minutes: 90 })
  })
})
