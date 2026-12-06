import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'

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
})
