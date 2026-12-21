import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import zhCN from '@/i18n/locales/zh-CN'

const testI18n = createI18n({ legacy: false, globalInjection: true, locale: 'zh-CN', fallbackLocale: 'zh-CN', messages: { 'zh-CN': zhCN } })

const api = vi.hoisted(() => ({ createNodePatchAssessmentApi: vi.fn(), createPatchBaselineApi: vi.fn(), getNodePatchAssessmentsApi: vi.fn(), getPatchPostureApi: vi.fn(), listPatchBaselinesApi: vi.fn() }))
const router = vi.hoisted(() => ({ push: vi.fn() }))
const session = vi.hoisted(() => ({ hasPermission: vi.fn() }))
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
vi.mock('vue-router', () => ({ useRouter: () => router }))
vi.mock('@/shared/session/user', () => session)

import NodePatchAssessmentPanel from './NodePatchAssessmentPanel.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' }, VCardText: { template: '<div><slot /></div>' }, VCardActions: { template: '<div><slot /></div>' }, VSpacer: { template: '<div />' },
  VSelect: { props: ['modelValue'], template: '<select :value="modelValue" />' }, VTextField: { props: ['modelValue'], template: '<input :value="modelValue" />' }, VTextarea: { props: ['modelValue'], template: '<textarea :value="modelValue" />' },
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' }, VAlert: { template: '<div><slot /></div>' }, VList: { template: '<div><slot /></div>' }, VListItem: { template: '<div><slot /></div>' }, VDialog: { template: '<div><slot /></div>' }, VChip: { template: '<span><slot /></span>' }, VTable: { template: '<table><slot /></table>' },
}

describe('NodePatchAssessmentPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    session.hasPermission.mockReturnValue(true)
    api.listPatchBaselinesApi.mockResolvedValue({ data: { data: { items: [] } } })
    api.getNodePatchAssessmentsApi.mockResolvedValue({ data: { data: { items: [] } } })
    api.getPatchPostureApi.mockResolvedValue({ data: { data: { totals: { nodes: 0, assessments: 0, compliant: 0, noncompliant: 0, unknown: 0, reboot_required: 0, os_support_ended: 0, coverage_percent: 0 }, baselines: [], group_distribution: [], platform_distribution: [], finding_status_distribution: [] } } })
    api.createPatchBaselineApi.mockResolvedValue({ data: { data: {
      baseline_id: 'baseline-1', name: 'linux-critical', description: '', platform: 'linux', package_manager: 'apt-get', enabled: true,
    } } })
  })

  it('links to global cluster policies instead of embedding a local baseline JSON editor', async () => {
    const wrapper = mount(NodePatchAssessmentPanel, { props: { nodeUuid: 'node-1' }, global: { plugins: [testI18n], stubs } })
    await flushPromises()
    expect(wrapper.find('[data-testid="patch-baseline-create"]').exists()).toBe(false)
    await wrapper.find('[data-testid="manage-global-policies"]').trigger('click')
    expect(router.push).toHaveBeenCalledWith({
      name: 'clusterMaintenance',
      query: { tab: 'policies' },
    })
  })

  it('opens the rolling remediation wizard with baseline package names', async () => {
    api.listPatchBaselinesApi.mockResolvedValueOnce({ data: { data: { items: [{
      baseline_id: 'baseline-1', name: 'linux-critical', description: '', enabled: true,
      required_packages: [{ name: 'openssl' }, { name: 'bash' }],
    }] } } })
    const wrapper = mount(NodePatchAssessmentPanel, { props: { nodeUuid: 'node-1' }, global: { plugins: [testI18n], stubs } })
    await flushPromises()
    await wrapper.find('[data-testid="patch-remediation-create"]').trigger('click')
    expect(router.push).toHaveBeenCalledWith({
      name: 'clusterMaintenance',
      query: { remediation_packages: 'openssl,bash', target_group_ids: '', target_tags: '' },
    })
  })

  it('passes the baseline target scope into the rolling-remediation wizard', async () => {
    api.listPatchBaselinesApi.mockResolvedValueOnce({ data: { data: { items: [{
      baseline_id: 'baseline-1', name: 'linux-critical', description: '', enabled: true,
      required_packages: [{ name: 'openssl' }], target_group_ids: [7, 8], required_tags: ['region:cn-east', 'role:worker'],
    }] } } })
    const wrapper = mount(NodePatchAssessmentPanel, { props: { nodeUuid: 'node-1' }, global: { plugins: [testI18n], stubs } })
    await flushPromises()
    await wrapper.find('[data-testid="patch-remediation-create"]').trigger('click')
    expect(router.push).toHaveBeenCalledWith({
      name: 'clusterMaintenance',
      query: { remediation_packages: 'openssl', target_group_ids: '7,8', target_tags: 'region:cn-east,role:worker' },
    })
  })

  it('renders a legacy posture response that lacks optional distributions', async () => {
    api.getPatchPostureApi.mockResolvedValueOnce({ data: { data: {
      totals: { nodes: 1, assessments: 1, compliant: 1, noncompliant: 0, unknown: 0 }, baselines: [],
    } } })
    const wrapper = mount(NodePatchAssessmentPanel, { props: { nodeUuid: 'node-1' }, global: { plugins: [testI18n], stubs } })
    await flushPromises()
    expect(wrapper.find('[data-testid="patch-posture-summary"]').text()).toContain('可见节点 1 台')
    expect(wrapper.text()).toContain('节点组：暂无')
  })
})
