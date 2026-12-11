import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, shallowMount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'

const mocks = vi.hoisted(() => ({
  approvePermissionsApi: vi.fn(),
  getPermissionRisksApi: vi.fn(),
  getPluginDetailApi: vi.fn(),
  showSuccess: vi.fn(),
}))

vi.mock('@/shared/api/plugins', () => ({
  approvePermissionsApi: (...args: any[]) => mocks.approvePermissionsApi(...args),
  getPermissionRisksApi: () => mocks.getPermissionRisksApi(),
  getPluginDetailApi: (pluginId: string) => mocks.getPluginDetailApi(pluginId),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: (...args: any[]) => mocks.showSuccess(...args),
    showWarning: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

import PermissionApproveDialog from './PermissionApproveDialog.vue'

describe('PermissionApproveDialog dependency approvals', () => {
  beforeEach(() => {
    mocks.approvePermissionsApi.mockReset()
    mocks.approvePermissionsApi.mockResolvedValue({ status: 1 })
    mocks.getPermissionRisksApi.mockReset()
    mocks.getPermissionRisksApi.mockResolvedValue({ data: {} })
    mocks.getPluginDetailApi.mockReset()
    mocks.getPluginDetailApi.mockImplementation(async (pluginId: string) => ({
      data: {
        id: pluginId,
        name: pluginId === 'example-agent' ? 'Agent Core' : 'Network Helper',
        approved_permissions: [],
        permission_requirements: [],
      },
    }))
    mocks.showSuccess.mockReset()
  })

  it('shows and saves current-plugin and dependency permissions as separate groups', async () => {
    const wrapper = shallowMount(PermissionApproveDialog, {
      props: {
        modelValue: false,
        pluginId: 'example-agent',
        pluginName: 'Agent Core',
        approvalMode: 'continue',
        pluginApprovals: [{
          plugin_id: 'network-helper',
          plugin_name: 'Network Helper',
          permission_details: [{
            permission: 'network.access',
            required: true,
            purpose: 'Send requests',
            effect: 'Access network',
          }],
        }, {
          plugin_id: 'example-agent',
          plugin_name: 'Agent Core',
          permission_details: [{
            permission: 'command.execute',
            required: true,
            purpose: 'Execute approved actions',
            effect: 'Run commands',
          }],
        }],
      },
      global: {
        mocks: {
          $t: (key: string) => key,
          $te: () => false,
          $i18n: { locale: 'zh-CN' },
        },
      },
    })

    await (wrapper.vm as any).loadData()

    expect((wrapper.vm as any).approvalGroups).toHaveLength(2)
    expect((wrapper.vm as any).approvalGroups.map((group: any) => group.pluginId)).toEqual([
      'network-helper',
      'example-agent',
    ])

    await (wrapper.vm as any).savePermissions()

    expect(mocks.approvePermissionsApi).toHaveBeenNthCalledWith(
      1,
      'network-helper',
      ['network.access'],
      { require_required: true },
    )
    expect(mocks.approvePermissionsApi).toHaveBeenNthCalledWith(
      2,
      'example-agent',
      ['command.execute'],
      { require_required: true },
    )
  })

  it('uses sm-outlined-list without per-item outlined boxes and renders full purpose/effect/warning without truncation', async () => {
    const vuetify = createVuetify({ components, directives })
    const wrapper = mount(PermissionApproveDialog, {
      props: {
        modelValue: true,
        pluginId: 'example-agent',
        pluginName: 'Agent Core',
        approvalMode: 'enable',
        permissionDetails: [{
          permission: 'cache:node_output:delete',
          group: 'cache',
          risk: 'medium',
          required: true,
          purpose: '访问缓存命名空间 node_output',
          effect: '仅通过宿主逻辑命名空间读写',
          warning: '允许插件访问逻辑缓存命名空间 node_output。',
        }],
      },
      global: {
        plugins: [vuetify],
        stubs: {
          'v-dialog': {
            props: ['modelValue'],
            template: '<div class="v-dialog-stub" v-if="modelValue"><slot /></div>',
          },
        },
        mocks: {
          $t: (key: string) => key,
          $te: () => false,
          $i18n: { locale: 'zh-CN' },
        },
      },
    })

    await (wrapper.vm as any).loadData()

    const list = wrapper.find('.permission-list')
    const item = wrapper.find('.permission-item')
    const subtitle = wrapper.find('.permission-detail')
    expect(list.exists()).toBe(true)
    expect(list.classes()).toContain('sm-outlined-list')
    expect(item.classes()).not.toContain('v-list-item--variant-outlined')
    expect(subtitle.text()).toContain('访问缓存命名空间 node_output')
    expect(subtitle.text()).toContain('仅通过宿主逻辑命名空间读写')
    expect(subtitle.text()).toContain('允许插件访问逻辑缓存命名空间 node_output。')
    wrapper.unmount()
  })
})
