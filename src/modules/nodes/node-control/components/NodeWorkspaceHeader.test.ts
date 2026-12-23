import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/i18n'

vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: vi.fn(), showWarning: vi.fn() },
}))

import message from '@/scripts/utils/message'
import NodeWorkspaceHeader from './NodeWorkspaceHeader.vue'

const stubs = {
  VIcon: true,
  VChip: { template: '<span v-bind="$attrs"><slot /></span>' },
  VBtn: { template: '<button v-bind="$attrs"><slot /></button>' },
  VTooltip: { template: '<span><slot name="activator" :props="{}" /><slot /></span>' },
  VMenu: { template: '<span><slot name="activator" :props="{}" /><slot /></span>' },
  VList: { template: '<div><slot /></div>' },
  VListItem: { props: ['title'], template: '<div v-bind="$attrs">{{ title }}<slot /></div>' },
  VListItemTitle: { template: '<span><slot /></span>' },
  VCard: { template: '<div><slot /></div>' },
  VTextField: { template: '<input />' },
  VProgressLinear: { template: '<div />' },
  VAlert: { template: '<div><slot /></div>' },
  RouterLink: { template: '<a><slot /></a>' },
}

describe('NodeWorkspaceHeader', () => {
  const originalLocale = i18n.global.locale.value

  afterEach(() => {
    i18n.global.locale.value = originalLocale
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('copies the displayed node UUID from the persistent node context', async () => {
    i18n.global.locale.value = 'zh-CN'
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const wrapper = mount(NodeWorkspaceHeader, {
      props: {
        nodeUuid: 'node-from-route',
        baseInfo: {
          node_uuid: 'node-from-base-info',
          node_name: 'edge-01',
          node_online: true,
          node_description: '',
          node_group: '',
          node_group_id: null,
          node_tags: [],
          safe_flags: {},
          node_system_info: null,
        },
      },
      global: { plugins: [i18n], stubs },
    })

    await wrapper.get('[data-testid="node-uuid-copy"]').trigger('click')

    expect(writeText).toHaveBeenCalledWith('node-from-base-info')
    expect(message.showSuccess).toHaveBeenCalledWith(null, '复制节点UUID成功')
  })

  it('shows maintenance remaining duration, gates reboot/shutdown separately, exposes config guide, and emits open-upgrade', async () => {
    i18n.global.locale.value = 'zh-CN'
    const futureIso = new Date(Date.now() + 95 * 60_000).toISOString()
    const wrapper = mount(NodeWorkspaceHeader, {
      props: {
        nodeUuid: 'node-1',
        online: true,
        effectivePermissions: ['node.view', 'node.power.reboot'],
        baseInfo: {
          node_uuid: 'node-1',
          node_name: 'edge-01',
          node_online: true,
          node_description: '',
          node_group: '',
          node_group_id: null,
          node_tags: [],
          safe_flags: {},
          node_system_info: null,
          agent_version: '1.0.0',
          latest_agent_version: '1.2.3',
          upgrade_available: true,
          maintenance_window: {
            window_id: 'mw-1',
            status: 'active',
            expires_at: futureIso,
          },
        },
      },
      global: { plugins: [i18n], stubs },
    })

    // Maintenance badge includes remaining duration
    const maintBadge = wrapper.get('[data-testid="header-maintenance-badge"]')
    expect(maintBadge.text()).toContain('维护模式')
    expect(maintBadge.text()).toMatch(/1h \d+m/)

    // Power menu exposes reboot only (not shutdown)
    expect(wrapper.find('[data-testid="header-power-reboot"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="header-power-shutdown"]').exists()).toBe(false)

    // Upgrade badge displays target version and emits open-upgrade
    const upgradeBadge = wrapper.get('[data-testid="header-upgrade-badge"]')
    expect(upgradeBadge.text()).toContain('1.2.3')
    await upgradeBadge.trigger('click')
    expect(wrapper.emitted('open-upgrade')).toHaveLength(1)

    // Config guide menu item emits open-config-guide
    await wrapper.get('[data-testid="header-config-guide"]').trigger('click')
    expect(wrapper.emitted('open-config-guide')).toHaveLength(1)

    wrapper.unmount()
  })

  it('hides unknown agent version and avoids double v prefix', () => {
    i18n.global.locale.value = 'zh-CN'
    const unknownWrapper = mount(NodeWorkspaceHeader, {
      props: {
        nodeUuid: 'node-2',
        baseInfo: {
          node_uuid: 'node-2',
          node_name: 'edge-02',
          node_online: true,
          node_description: '',
          node_group: '',
          node_group_id: null,
          node_tags: [],
          safe_flags: {},
          node_system_info: null,
          agent_version: 'unknown',
        },
      },
      global: { plugins: [i18n], stubs },
    })
    expect(unknownWrapper.text()).not.toContain('vunknown')
    expect(unknownWrapper.text()).not.toContain('unknown')
    unknownWrapper.unmount()

    const prefixedWrapper = mount(NodeWorkspaceHeader, {
      props: {
        nodeUuid: 'node-prefixed',
        baseInfo: {
          node_uuid: 'node-prefixed',
          node_name: 'edge-prefixed',
          node_online: true,
          node_description: '',
          node_group: '',
          node_group_id: null,
          node_tags: [],
          safe_flags: {},
          node_system_info: null,
          agent_version: 'v2.1.0',
        },
      },
      global: { plugins: [i18n], stubs },
    })
    expect(prefixedWrapper.text()).toContain('v2.1.0')
    expect(prefixedWrapper.text()).not.toContain('vv2.1.0')
    prefixedWrapper.unmount()
  })
})
