import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  createMaintenanceProtectionRuleApi: vi.fn(),
  deleteMaintenanceProtectionRuleApi: vi.fn(),
  listMaintenanceProtectionRulesApi: vi.fn(),
  updateMaintenanceProtectionRuleApi: vi.fn(),
}))
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
vi.mock('@/shared/session/user', () => ({ hasPermission: vi.fn(() => true) }))

import NodeMaintenanceProtectionRules from './NodeMaintenanceProtectionRules.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' }, VCardText: { template: '<div><slot /></div>' },
  VCardActions: { template: '<div><slot /></div>' }, VSpacer: { template: '<div />' }, VAlert: { template: '<div><slot /></div>' },
  VList: { template: '<div><slot /></div>' }, VListItem: { props: ['title', 'subtitle'], template: '<div>{{ title }} {{ subtitle }}<slot /><slot name="append" /></div>' }, VChip: { template: '<span><slot /></span>' },
  VBtn: { props: ['loading'], template: '<button @click="$emit(\'click\')"><slot /></button>' }, VDialog: { props: ['modelValue'], template: '<div><slot /></div>' },
  VSelect: { template: '<select />' }, VTextarea: { template: '<textarea />' }, VCheckbox: { template: '<input type="checkbox" />' }, VIcon: true,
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

  it('loads node-applicable rules through the shared API', async () => {
    const wrapper = mount(NodeMaintenanceProtectionRules, { props: { nodeUuid: 'node-1' }, global: { stubs } })
    await flushPromises()
    expect(api.listMaintenanceProtectionRulesApi).toHaveBeenCalledWith('node-1')
    expect(wrapper.text()).toContain('节点 · image')
  })

  it('creates a structured global rule through the shared API', async () => {
    const wrapper = mount(NodeMaintenanceProtectionRules, { props: { nodeUuid: 'node-1' }, global: { stubs } })
    await flushPromises()
    const vm = wrapper.vm as unknown as { scope: 'global'; resourceType: 'volume'; selectorJson: string; enabled: boolean; save: () => Promise<void> }
    vm.scope = 'global'
    vm.resourceType = 'volume'
    vm.selectorJson = '{"labels":{"keep":"true"}}'
    vm.enabled = true
    await vm.save()
    expect(api.createMaintenanceProtectionRuleApi).toHaveBeenCalledWith('node-1', {
      scope: 'global', resource_type: 'volume', selector: { labels: { keep: 'true' } }, enabled: true,
    })
  })
})
