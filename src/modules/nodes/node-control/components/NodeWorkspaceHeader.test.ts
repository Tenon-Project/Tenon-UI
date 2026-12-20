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
  VChip: { template: '<span><slot /></span>' },
  VBtn: { template: '<button><slot /></button>' },
  VTooltip: { template: '<span><slot name="activator" :props="{}" /><slot /></span>' },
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
})
