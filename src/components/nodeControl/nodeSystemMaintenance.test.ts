import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import zhCN from '@/i18n/locales/zh-CN'

const api = vi.hoisted(() => ({
  getNodeSystemMaintenanceProfileApi: vi.fn(), listNodeSystemMaintenanceOperationsApi: vi.fn(),
  preflightNodeSystemMaintenanceApi: vi.fn(), createNodeSystemMaintenanceOperationApi: vi.fn(),
  confirmNodeSystemMaintenanceOperationApi: vi.fn(), cancelNodeSystemMaintenanceOperationApi: vi.fn(),
  getNodeMaintenanceModeApi: vi.fn(), enterNodeMaintenanceModeApi: vi.fn(), exitNodeMaintenanceModeApi: vi.fn(),
  extendNodeMaintenanceModeApi: vi.fn(),
  listNodeAgentUpgradeOperationsApi: vi.fn(), createNodeAgentUpgradeOperationApi: vi.fn(),
}))
const session = vi.hoisted(() => ({ hasPermission: vi.fn() }))
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
vi.mock('@/shared/session/user', () => session)
// 组件模板与脚本都走 i18n：这里给真实 vue-i18n 实例，语言包用 zh-CN，
// 断言的就是用户实际看到的文案，同时顺带校验 key 是否存在。
import { createI18n } from 'vue-i18n'

const testI18n = createI18n({ legacy: false, globalInjection: true, locale: 'zh-CN', fallbackLocale: 'zh-CN', messages: { 'zh-CN': zhCN } })

vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))

import NodeSystemMaintenance from './nodeSystemMaintenance.vue'

const stubs = {
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  VAlert: { template: '<div><slot /></div>' }, VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<div><slot /></div>' }, VCardTitle: { template: '<h3><slot /></h3>' },
  VDialog: { template: '<div><slot /></div>' }, VCardActions: { template: '<div><slot /></div>' }, VSpacer: true,
  VIcon: true, VSelect: true, VTextField: true, VAutocomplete: true, VBtnToggle: true, VExpansionPanels: { template: '<div><slot /></div>' }, VExpansionPanel: { template: '<div><slot /></div>' }, VList: { template: '<div><slot /></div>' }, VListItem: { props: ['title', 'subtitle'], template: '<div>{{ title }} {{ subtitle }}<slot /></div>' },
  NodeNetworkDiagnostics: true, NodeDiagnosticPackage: true, NodeSystemLogs: true,
  NodeInventoryPanel: true, NodePackageInventoryPanel: true, NodeMaintenancePreviewPanel: true, NodeMaintenanceProtectionRules: true,
  NodePatchAssessmentPanel: true, NodeSbomPanel: true, NodeVulnerabilityPanel: true,
  // 离线态由共享组件渲染，这里用内联文本替身，断言「离线时不渲染维护表单」。
  NodeOfflineOverlay: {
    props: ['flag'],
    template: '<div v-if="flag">节点离线中</div>',
  },
}


const globalOptions = {
  plugins: [testI18n],
  // globalInjection 负责模板里的 $t；mocks 作为兜底，顺序无关。
  mocks: { $t: (key: string, params?: Record<string, unknown>) => {
    const raw = (testI18n.global as any).t(key)
    return params ? String(raw) : String(raw)
  } },
  stubs,
  directives: { permission: () => undefined },
}

describe('nodeSystemMaintenance', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    session.hasPermission.mockReturnValue(true)
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({ data: { data: { support_state: 'supported', system_maintenance_enabled: true, enabled_features: { docker_manager: true, node_upgrade: true }, product_name: 'Ubuntu', package_manager: 'apt-get', capabilities: ['check_system_updates'] } } })
    api.listNodeSystemMaintenanceOperationsApi.mockResolvedValue({ data: { data: [] } })
    api.getNodeMaintenanceModeApi.mockResolvedValue({ data: { data: { status: 'none' } } })
    api.listNodeAgentUpgradeOperationsApi.mockResolvedValue({ data: { data: { items: [] } } })
  })

  it.each([
    ['linux', 'root', true, 'root（root：是）'],
    ['linux', 'runner', false, 'runner（root：否）'],
    ['macos', 'root', true, 'root（root：是）'],
    ['windows', 'SYSTEM', true, 'SYSTEM（管理员：是）'],
    ['windows', 'runner', false, 'runner（管理员：否）'],
  ])('shows the account and platform privilege for %s/%s', async (os_family, execution_identity, elevated, expected) => {
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({ data: { data: {
      support_state: 'supported', os_family, execution_identity, elevated, capabilities: [],
    } } })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    expect(wrapper.text()).toContain(expected)
    expect(wrapper.text()).not.toContain('已提权')
    wrapper.unmount()
  })

  it('shows the offline state instead of disabled maintenance forms', async () => {
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: false }, global: globalOptions })
    await flushPromises()
    // 离线时只应看到离线态，不能渲染维护表单，也不该发起能力查询。
    expect(wrapper.text()).toContain('节点离线中')
    expect(wrapper.text()).not.toContain('节点维护模式')
    expect(api.getNodeSystemMaintenanceProfileApi).not.toHaveBeenCalled()
  })

  it('explains unsupported profiles without exposing a command input', async () => {
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({ data: { data: { support_state: 'unrecognized', capabilities: [] } } })
    const wrapper = mount(NodeSystemMaintenance, {
      props: { nodeUuid: 'node-1', online: true },
      global: globalOptions,
    })
    await flushPromises()
    expect(wrapper.text()).toContain('节点尚未上报受支持的系统维护能力。')
    expect(wrapper.text()).not.toContain('软件包标识（从搜索结果选择后填入）')
  })

  it('shows the maintenance-mode control backed by the node API', async () => {
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    expect(api.getNodeMaintenanceModeApi).toHaveBeenCalledWith('node-1')
    expect(wrapper.text()).toContain('节点维护模式')
  })

  it('hides disabled operations while retaining existing task records', async () => {
    api.getNodeSystemMaintenanceProfileApi.mockResolvedValue({ data: { data: {
      support_state: 'supported', system_maintenance_enabled: false,
      enabled_features: { docker_manager: false, node_upgrade: false }, capabilities: ['check_system_updates'],
    } } })
    api.listNodeSystemMaintenanceOperationsApi.mockResolvedValue({ data: { data: [{ operation_id: 'old-1', operation: 'check_system_updates', status: 'succeeded' }] } })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    expect(wrapper.find('[data-testid="controlled-maintenance"]').exists()).toBe(false)
    expect(wrapper.find('.agent-upgrade-card').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'NodeMaintenancePreviewPanel' }).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('安全开关')
    expect(wrapper.text()).toContain('维护历史')
    expect(wrapper.text()).toContain('check_system_updates')
    const vm = wrapper.vm as unknown as { inspect: () => Promise<void>; submit: () => Promise<void>; preflight: unknown }
    vm.preflight = { ok: true }
    await vm.inspect()
    await vm.submit()
    expect(api.preflightNodeSystemMaintenanceApi).not.toHaveBeenCalled()
    expect(api.createNodeSystemMaintenanceOperationApi).not.toHaveBeenCalled()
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
    api.getNodeMaintenanceModeApi.mockResolvedValue({ data: { data: {
      window_id: 'window-1', status: 'active', drain_status: 'drained', reason: 'patch', expires_at: '2026-07-16T02:00:00Z',
    } } })
    api.extendNodeMaintenanceModeApi.mockResolvedValue({ data: { data: { status: 'active' } } })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    const vm = wrapper.vm as unknown as { maintenanceExtensionDuration: number; extendMaintenanceMode: () => Promise<void> }
    vm.maintenanceExtensionDuration = 90
    await vm.extendMaintenanceMode()
    expect(api.extendNodeMaintenanceModeApi).toHaveBeenCalledWith('node-1', 'window-1', { duration_minutes: 90 })
  })

  it('submits a validated agent upgrade through the shared node API and refreshes its history', async () => {
    api.createNodeAgentUpgradeOperationApi.mockResolvedValue({ data: { data: { status: 'pending' } } })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      agentUpgradeVersion: string
      agentUpgradeSourceUrl: string
      agentUpgradeSourceSha256: string
      agentUpgradeRequirementsUrl: string
      agentUpgradeRequirementsSha256: string
      submitAgentUpgrade: () => Promise<void>
    }
    vm.agentUpgradeVersion = '2.4.0'
    vm.agentUpgradeSourceUrl = 'https://updates.example.test/agent.whl'
    vm.agentUpgradeSourceSha256 = 'a'.repeat(64)
    vm.agentUpgradeRequirementsUrl = 'https://updates.example.test/requirements.txt'
    vm.agentUpgradeRequirementsSha256 = 'b'.repeat(64)

    await vm.submitAgentUpgrade()

    expect(api.createNodeAgentUpgradeOperationApi).toHaveBeenCalledWith('node-1', expect.objectContaining({
      target_version: '2.4.0',
      source_url: 'https://updates.example.test/agent.whl',
      source_sha256: 'a'.repeat(64),
      requirements_url: 'https://updates.example.test/requirements.txt',
      requirements_sha256: 'b'.repeat(64),
      idempotency_key: expect.any(String),
    }))
    expect(api.listNodeAgentUpgradeOperationsApi).toHaveBeenCalledTimes(2)
  })

  it('routes selected Homebrew updates to a package upgrade with their explicit kind', async () => {
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      profile: Record<string, unknown>
      focusedOperation: Record<string, any>
      selectedUpdateIds: string[]
      selected: string
      selectedPackageIds: string[]
      packageKind: string
      prepareSelectedUpdates: () => void
    }
    vm.profile = { support_state: 'supported', system_maintenance_enabled: true, os_family: 'macos', package_manager: 'brew', capabilities: ['check_package_updates'] }
    vm.focusedOperation = {
      operation: 'check_package_updates',
      result: { result: { updates: [{ id: 'visual-studio-code', title: 'Visual Studio Code', categories: ['homebrew', 'cask'] }] } },
    }
    vm.selectedUpdateIds = ['visual-studio-code']
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('升级已选择的软件包')
    vm.prepareSelectedUpdates()

    expect(vm.selected).toBe('upgrade_packages')
    expect(vm.selectedPackageIds).toEqual(['visual-studio-code'])
    expect(vm.packageKind).toBe('cask')
    expect(vm.selectedUpdateIds).toEqual([])
  })

  it('groups system and package updates by Windows or macOS source and keeps the selected payload typed', async () => {
    api.preflightNodeSystemMaintenanceApi.mockResolvedValue({ data: { data: { ok: true, blockers: [] } } })
    const wrapper = mount(NodeSystemMaintenance, { props: { nodeUuid: 'node-1', online: true }, global: globalOptions })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      profile: Record<string, unknown>
      selected: string
      maintenanceOperationItems: Array<{ type?: string; title: string; value?: string }>
      inspect: () => Promise<void>
    }
    vm.profile = {
      support_state: 'supported', system_maintenance_enabled: true, os_family: 'windows', package_manager: 'winget',
      capabilities: ['check_system_updates', 'install_system_updates', 'upgrade_all_packages'],
    }
    await wrapper.vm.$nextTick()
    expect(vm.maintenanceOperationItems.map(item => item.title)).toEqual(expect.arrayContaining([
      'Windows 系统更新', 'winget 软件包', '检查系统更新', '升级全部软件包',
    ]))
    vm.selected = 'upgrade_all_packages'
    await vm.inspect()
    expect(api.preflightNodeSystemMaintenanceApi).toHaveBeenLastCalledWith('node-1', expect.objectContaining({ operation: 'upgrade_all_packages' }))

    vm.profile = {
      support_state: 'supported', os_family: 'macos', package_manager: 'brew',
      capabilities: ['check_system_updates', 'check_package_updates', 'upgrade_packages'],
    }
    await wrapper.vm.$nextTick()
    expect(vm.maintenanceOperationItems.map(item => item.title)).toEqual(expect.arrayContaining([
      'macOS 系统更新', 'Homebrew 软件包', '检查软件包更新',
    ]))
  })
})
