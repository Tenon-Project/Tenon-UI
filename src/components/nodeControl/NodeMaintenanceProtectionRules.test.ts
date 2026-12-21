import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  createMaintenanceProtectionRuleApi: vi.fn(),
  deleteMaintenanceProtectionRuleApi: vi.fn(),
  listMaintenanceProtectionRulesApi: vi.fn(),
  updateMaintenanceProtectionRuleApi: vi.fn(),
}))
const routerPush = vi.hoisted(() => vi.fn())
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
vi.mock('@/shared/session/user', () => ({ hasPermission: vi.fn(() => true) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: routerPush }) }))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      if (!params) return key
      return `${key}:${JSON.stringify(params)}`
    },
  }),
}))

import NodeMaintenanceProtectionRules from './NodeMaintenanceProtectionRules.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' }, VCardText: { template: '<div><slot /></div>' },
  VCardActions: { template: '<div><slot /></div>' }, VSpacer: { template: '<div />' }, VAlert: { template: '<div><slot /></div>' },
  VList: { template: '<div><slot /></div>' }, VListItem: { props: ['title', 'subtitle'], template: '<div><slot name="prepend" />{{ title }} {{ subtitle }}<slot /><slot name="append" /></div>' }, VChip: { template: '<span><slot /></span>' },
  VBtn: { props: ['loading'], template: '<button :data-testid="$attrs[\'data-testid\']" @click="$emit(\'click\')"><slot /></button>' }, VDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
  VSelect: { template: '<select />' }, VTextField: { template: '<input />' }, VCombobox: { template: '<input />' }, VCheckbox: { template: '<input type="checkbox" />' }, VIcon: true,
}

const globalConfig = {
  stubs,
  mocks: { $t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key },
}

describe('NodeMaintenanceProtectionRules', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.listMaintenanceProtectionRulesApi.mockResolvedValue({ data: { data: { items: [{
      rule_id: 7, scope: 'node', node_uuid: 'node-1', resource_type: 'image', selector: { resource_ids: ['sha256:protected'] }, enabled: true, created_at: '2026-07-16T00:00:00Z',
    }] } } })
    api.createMaintenanceProtectionRuleApi.mockResolvedValue({ data: { data: {
      rule_id: 8, scope: 'global', node_uuid: '', resource_type: 'volume', selector: { labels: { keep: 'true' } }, enabled: true, created_at: '2026-07-16T00:00:00Z',
    } } })
  })

  it('loads node-applicable rules through the shared API with structured summary and global policies link', async () => {
    const wrapper = mount(NodeMaintenanceProtectionRules, { props: { nodeUuid: 'node-1' }, global: globalConfig })
    await flushPromises()
    expect(api.listMaintenanceProtectionRulesApi).toHaveBeenCalledWith('node-1')
    expect(wrapper.text()).toContain('image')
    expect(wrapper.text()).toContain('sha256:protected')
    expect(wrapper.text()).toContain('node.control.systemMaintenance.protection.badgeNode')

    await wrapper.find('[data-testid="manage-global-policies-link"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ path: '/node_manager/cluster_maintenance', query: { tab: 'policies' } })
  })

  it('creates a structured global rule without raw JSON editor', async () => {
    const wrapper = mount(NodeMaintenanceProtectionRules, { props: { nodeUuid: 'node-1' }, global: globalConfig })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      scope: 'global'
      resourceType: 'volume'
      labelRows: Array<{ key: string; value: string }>
      resourceIds: string[]
      enabled: boolean
      save: () => Promise<void>
    }
    vm.scope = 'global'
    vm.resourceType = 'volume'
    vm.labelRows = [{ key: 'keep', value: 'true' }]
    vm.resourceIds = []
    vm.enabled = true
    await vm.save()
    expect(api.createMaintenanceProtectionRuleApi).toHaveBeenCalledWith('node-1', {
      scope: 'global', resource_type: 'volume', selector: { labels: { keep: 'true' } }, enabled: true,
    })
  })
})
