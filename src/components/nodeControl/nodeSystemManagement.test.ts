import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  confirmNodeSystemManagementRollbackApi: vi.fn(),
  createNodeSystemManagementOperationApi: vi.fn(),
  getNodeSystemManagementCapabilitiesApi: vi.fn(),
  listNodeSystemManagementOperationsApi: vi.fn(),
  refreshNodeSystemManagementCapabilitiesApi: vi.fn(),
}))

vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
// 组件模板与脚本都走 i18n，测试里回显 key 以便断言文案来源。
vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => {
    if (!params) return key
    return Object.entries(params).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), key)
  } }),
}))

import NodeSystemManagement from './nodeSystemManagement.vue'

const stubs = {
  VIcon: true,
  VBtn: { props: ['disabled'], template: '<button :disabled="disabled"><slot /></button>' },
  VAlert: { template: '<div><slot /></div>' },
  VTabs: { template: '<div><slot /></div>' }, VTab: { template: '<button><slot /></button>' },
  VWindow: { template: '<div><slot /></div>' }, VWindowItem: { template: '<div><slot /></div>' },
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' }, VCardText: { template: '<div><slot /></div>' },
  VSelect: true, VTextField: true, VBtnToggle: { template: '<div><slot /></div>' }, VList: { template: '<div><slot /></div>' }, VListItem: { template: '<div><slot /></div>' },
  // 离线态由共享组件渲染，这里用内联文本替身，断言「离线时不渲染能力表单」。
  NodeOfflineOverlay: {
    props: ['flag'],
    template: '<div v-if="flag">节点离线中</div>',
  },
}

describe('nodeSystemManagement', () => {
  it('shows the offline state without loading unavailable capabilities', async () => {
    const wrapper = mount(NodeSystemManagement, {
      props: { nodeUuid: 'node-1', online: false },
      global: { stubs },
    })
    await flushPromises()

    // 离线时只呈现离线态，不渲染服务/防火墙表单，也不请求能力。
    expect(wrapper.text()).toContain('节点离线中')
    expect(wrapper.text()).not.toContain('服务管理')
    expect(api.getNodeSystemManagementCapabilitiesApi).not.toHaveBeenCalled()
  })
})
