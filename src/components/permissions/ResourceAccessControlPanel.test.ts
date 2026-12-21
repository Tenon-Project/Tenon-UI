import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const mocks = vi.hoisted(() => ({
  listGrants: vi.fn(),
  listRoleTemplates: vi.fn(),
  getScopeCatalog: vi.fn(),
  deleteGrant: vi.fn(),
  updateGrant: vi.fn(),
  createGrant: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/shared/api/resourceGrants', () => ({
  default: {
    listGrants: mocks.listGrants,
    listRoleTemplates: mocks.listRoleTemplates,
    getScopeCatalog: mocks.getScopeCatalog,
    deleteGrant: mocks.deleteGrant,
    updateGrant: mocks.updateGrant,
    createGrant: mocks.createGrant,
  },
}))

import ResourceAccessControlPanel from './ResourceAccessControlPanel.vue'

const GRANT = {
  id: 'grant-1',
  principalType: 'user',
  principalId: 7,
  principalName: 'ops-user',
  scopeType: 'node',
  scopeId: 'node-123',
  effect: 'allow',
  roleTemplateKey: 'node_admin',
  roleTemplateName: '节点管理',
  permissionCodes: [],
  scheduleEnabled: false,
  weekdays: 127,
  startTime: null,
  endTime: null,
  expiresAt: null,
  note: '',
}

const vuetify = createVuetify()

const stubs = {
  // VDialog 依赖真实 visualViewport 定位，happy-dom 不提供；只替换浮层容器。
  'v-dialog': {
    props: ['modelValue'],
    template: '<section v-if="modelValue" data-testid="confirm-dialog"><slot /></section>',
  },
  ResourceGrantEditorDialog: { template: '<div data-testid="grant-editor" />' },
}

function mountPanel() {
  return mount(ResourceAccessControlPanel, {
    props: { scopeType: 'node' as const, scopeId: 'node-123', canManage: true },
    global: { plugins: [vuetify], stubs, mocks: { $t: (key: string) => key } },
  })
}

const buttonByText = (wrapper: ReturnType<typeof mountPanel>, text: string) => (
  wrapper.findAll('button').filter((button) => button.text() === text)[0]
)

describe('ResourceAccessControlPanel authorization safety', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.listGrants.mockResolvedValue({ grants: [{ ...GRANT }], inheritedGrants: [] })
    mocks.listRoleTemplates.mockResolvedValue([])
    mocks.getScopeCatalog.mockResolvedValue([])
  })

  it('computes canManage from effectivePermissions on AccessControlPanel', async () => {
    const { default: AccessControlPanel } = await import(
      '@/modules/nodes/node-control/panels/AccessControlPanel.vue'
    )
    const mountWithPerms = (effectivePermissions?: readonly string[] | null) => {
      const probe = { props: {} as Record<string, unknown> }
      const wrapper = mount(AccessControlPanel, {
        props: { nodeUuid: 'node-123', effectivePermissions },
        global: {
          plugins: [vuetify],
          mocks: { $t: (key: string) => key },
          stubs: {
            ResourceAccessControlPanel: {
              props: ['canManage'],
              template: '<div />',
              created() {
                probe.props = { canManage: this.canManage }
              },
            },
          },
        },
      })
      wrapper.unmount()
      return probe.props.canManage
    }

    expect(mountWithPerms(['*'])).toBe(true)
    expect(mountWithPerms(['node.access.manage'])).toBe(true)
    expect(mountWithPerms(['node.edit'])).toBe(true)
    expect(mountWithPerms(['node.view'])).toBe(false)
    expect(mountWithPerms([])).toBe(false)
    expect(mountWithPerms(null)).toBe(false)
    expect(mountWithPerms(undefined)).toBe(false)
  })

  it('renders inherited permissions as collapsible chips with +N toggle', async () => {
    mocks.listGrants.mockResolvedValue({
      grants: [],
      inheritedGrants: [
        {
          ...GRANT,
          id: 'inh-1',
          scopeType: 'node_group',
          scopeId: 'group-1',
          scopeName: 'prod',
          roleTemplateKey: '',
          roleTemplateName: '',
          permissionCodes: ['node.view', 'node.file.read', 'node.docker.read', 'node.terminal.connect', 'node.edit'],
        },
      ],
    })
    const wrapper = mountPanel()
    await flushPromises()

    const toggle = wrapper.find('[data-test="inherited-perm-toggle"]')
    expect(toggle.exists()).toBe(true)
    expect(toggle.text()).toBe('+2')
    expect(wrapper.text()).not.toContain('node.terminal.connect')

    await toggle.trigger('click')
    expect(wrapper.text()).toContain('node.terminal.connect')
    expect(wrapper.text()).toContain('node.edit')
    wrapper.unmount()
  })

  it('keeps the access panel focused on grants', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.text()).toContain('ops-user')
    expect(wrapper.text()).not.toContain('权限模拟')
    expect(wrapper.find('input[type="number"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('requires an explicit confirmation before revoking a grant', async () => {
    mocks.deleteGrant.mockResolvedValue({})
    const wrapper = mountPanel()
    await flushPromises()
    expect(mocks.deleteGrant).not.toHaveBeenCalled()

    // 行内删除按钮只打开确认对话框，不直接执行撤销。
    const rowButtons = wrapper.findAll('tbody button')
    await rowButtons[rowButtons.length - 1].trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="confirm-dialog"]').exists()).toBe(true)
    expect(mocks.deleteGrant).not.toHaveBeenCalled()

    await buttonByText(wrapper, 'permissionManagement.resourceGrants.revokeConfirmAction').trigger('click')
    await flushPromises()

    expect(mocks.deleteGrant).toHaveBeenCalledWith('grant-1')
    expect(wrapper.emitted('changed')).toHaveLength(1)
    expect(wrapper.find('[data-testid="confirm-dialog"]').exists()).toBe(false)
  })

  it('keeps the confirmation open with a readable error when revoking fails', async () => {
    mocks.deleteGrant.mockRejectedValue(new Error('授权已被其他管理员修改'))
    const wrapper = mountPanel()
    await flushPromises()

    const rowButtons = wrapper.findAll('tbody button')
    await rowButtons[rowButtons.length - 1].trigger('click')
    await flushPromises()
    await buttonByText(wrapper, 'permissionManagement.resourceGrants.revokeConfirmAction').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="confirm-dialog"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="confirm-dialog"] [role="alert"]').text())
      .toContain('授权已被其他管理员修改')
    expect(wrapper.emitted('changed')).toBeUndefined()
  })

  it('revokes once even when the confirm button is triggered twice', async () => {
    let resolveDelete!: (value: unknown) => void
    mocks.deleteGrant.mockImplementation(() => new Promise((resolve) => { resolveDelete = resolve }))
    const wrapper = mountPanel()
    await flushPromises()

    const rowButtons = wrapper.findAll('tbody button')
    await rowButtons[rowButtons.length - 1].trigger('click')
    await flushPromises()

    const confirmButton = wrapper.findAll('button')
      .filter((button) => button.text() === 'permissionManagement.resourceGrants.revokeConfirmAction')[0]
    await confirmButton.trigger('click')
    await confirmButton.trigger('click')
    await flushPromises()

    expect(mocks.deleteGrant).toHaveBeenCalledTimes(1)

    resolveDelete({})
    await flushPromises()
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })
})
