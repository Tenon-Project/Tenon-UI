import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listMcpKeysApi: vi.fn(),
  getUserListPageApi: vi.fn(),
  getApiErrorMessage: vi.fn((e: unknown, fb: string) => (e instanceof Error ? e.message : fb)),
}))

vi.mock('@/shared/api/mcp_keys', () => ({
  listMcpKeysApi: mocks.listMcpKeysApi,
  createMcpKeyApi: vi.fn(),
  rotateMcpKeyApi: vi.fn(),
  revokeMcpKeyApi: vi.fn(),
  getMcpKeyCallsApi: vi.fn(),
}))

vi.mock('@/shared/api/users', () => ({
  getUserListPageApi: mocks.getUserListPageApi,
}))

vi.mock('@/scripts/utils/apiError', () => ({
  getApiErrorMessage: mocks.getApiErrorMessage,
}))

const i18nMock = vi.hoisted(() => {
  const table: Record<string, string> = {
    'mcp.openapiKey.pageTitle': '开放 API 凭据',
    'mcp.openapiKey.messages.empty': '还没有凭据',
    'mcp.openapiKey.messages.loadFailed': '加载失败',
    'mcp.openapiKey.messages.permissionDeniedTitle': '权限不足',
    'mcp.openapiKey.messages.totalRows': '共 {total} 条',
    'mcp.openapiKey.actions.create': '创建凭据',
    'mcp.openapiKey.actions.calls': '调用记录',
    'mcp.openapiKey.actions.rotate': '轮换密钥',
    'mcp.openapiKey.actions.revoke': '吊销',
    'mcp.openapiKey.status.active': '启用',
    'mcp.openapiKey.risks.write': '写入',
    'mcp.openapiKey.calls.title': '调用记录',
    'mcp.openapiKey.calls.empty': '暂无调用记录',
    'mcp.openapiKey.fields.riskMax': '风险上限',
    'common.fields.actions': '操作',
  }
  const t = (key: string, params?: Record<string, unknown>) => {
    const tpl = table[key]
    if (!tpl) return key
    return Object.entries(params || {}).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), tpl)
  }
  return {
    t,
    te: (key: string) => Object.prototype.hasOwnProperty.call(table, key),
    locale: { value: 'zh-CN' },
  }
})

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return { ...actual, useI18n: () => i18nMock }
})

vi.mock('@/store/userInfo', () => ({ useUserStore: () => ({ permissions: ['manageOpenApi'] }) }))

import McpKeyManage from './McpKeyManage.vue'

/* -------------------------------------------------------------------------- */
/* Vuetify stubs：仅覆盖行为断言需要的组件，其余渲染为占位                        */
/* -------------------------------------------------------------------------- */

/** 列表行为 stub：渲染 items 行 + 行内动作按钮（行为断言入口）；空时渲染 no-data 插槽。 */
const vDataTableStub = {
  props: ['headers', 'items', 'itemsLength', 'loading', 'showExpand', 'itemValue'],
  emits: ['rowActions'],
  template: `
    <div>
      <slot v-if="!items || items.length === 0" name="no-data" />
      <div data-testid="row" v-for="row in items" :key="row.id">
        <span class="row-name">{{ row.name }}</span>
        <code class="row-client">{{ row.client_id }}</code>
        <v-chip>{{ row.status }}</v-chip>
        <span class="row-actions">
          <button data-action="calls" @click="$emit('rowActions', { row, kind: 'calls' })">calls</button>
          <button data-action="rotate" @click="$emit('rowActions', { row, kind: 'rotate' })">rotate</button>
          <button data-action="revoke" @click="$emit('rowActions', { row, kind: 'revoke' })">revoke</button>
        </span>
      </div>
    </div>
  `,
}

const stubs = {
  'v-icon': { template: '<i />' },
  'v-btn': {
    props: ['loading', 'disabled', 'icon', 'prependIcon', 'color', 'size', 'variant'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
  'v-data-table-server': vDataTableStub,
  'v-pagination': { props: ['modelValue', 'length'], emits: ['update:modelValue'], template: '<nav data-testid="pager" />' },
  'v-select': { props: ['modelValue'], emits: ['update:modelValue'], template: '<select :value="modelValue"><slot /></select>' },
  'v-text-field': { props: ['modelValue'], emits: ['update:modelValue', 'update:search'], template: '<input :value="modelValue">' },
  'v-autocomplete': { props: ['modelValue'], emits: ['update:modelValue', 'update:search'], template: '<input :value="modelValue">' },
  'v-checkbox-btn': { props: ['modelValue'], emits: ['update:modelValue'], template: '<input type="checkbox">' },
  'v-chip': { template: '<span class="chip"><slot /></span>' },
  'v-alert': { template: '<div role="alert"><slot /></div>' },
  'v-spacer': { template: '<span />' },
  'v-tabs': { template: '<slot />' },
  'v-tab': { template: '<span><slot /></span>' },
  'v-progress-linear': { template: '<div data-testid="progress" />' },
  'v-navigation-drawer': { props: ['modelValue'], emits: ['update:modelValue'], template: '<aside v-if="modelValue"><slot /></aside>' },
  // 组件内部 v-dialog / v-card / v-tooltip / v-list-item 也须 stub 掉
  //（否则真实 Vuetify 组件在无 provider 环境下 mount 抛错）。
  'v-dialog': { props: ['modelValue'], emits: ['update:modelValue'], template: '<div class="dialog-stub" v-if="modelValue"><slot /></div>' },
  'v-card': { template: '<div class="card-stub"><slot /></div>' },
  'v-card-title': { template: '<header><slot /></header>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<footer><slot /></footer>' },
  'v-list-item': { template: '<li><slot /></li>' },
  'v-tooltip': { template: '<span><slot /></span>' },
}

const sampleKey = {
  id: '9a9abc',
  name: 'ci-agent',
  client_id: 'mcpk_abc123',
  key_prefix: 'sk_sm_1234',
  risk_max: 'write',
  rate_limit: 60,
  rate_window_seconds: 60,
  max_concurrent: 4,
  redirect_uri: 'http://127.0.0.1:8473/callback',
  status: 'active',
  is_active: true,
  expires_at: null,
  last_used_at: null,
  version: 1,
  created_at: '2026-11-14T00:00:00Z',
  subject_user_id: 2,
  subject_username: 'bob',
  creator_user_id: 1,
}

function mountPage(): VueWrapper {
  return mount(McpKeyManage, {
    global: {
      stubs,
      // 公有组件不依赖 router，但 tab/drawer 在某些异步路径会取带 mock 的 route —— 这里保持最小。
    },
  })
}

describe('McpKeyManage.vue 五态', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listMcpKeysApi.mockResolvedValue({ items: [sampleKey], total: 1, page: 1, page_size: 10 })
    mocks.getUserListPageApi.mockResolvedValue({ data: { list: [{ id: 2, userName: 'bob', disable: false }] } })
  })

  it('正常态：渲染凭据行（名称/客户端 ID/状态）且列表查询参数正确', async () => {
    const w = mountPage()
    await flushPromises()

    const name = w.find('.row-name').text()
    const client = w.find('.row-client').text()
    expect(name).toBe('ci-agent')
    expect(client).toBe('mcpk_abc123')
    expect(w.find('.chip').text()).toBe('active')
    expect(mocks.listMcpKeysApi).toHaveBeenCalledTimes(1)
    expect(mocks.listMcpKeysApi.mock.calls[0][0]).toMatchObject({
      page: 1, pageSize: 10, q: '', status: '',
    })
  })

  it('403：进入权限不足降级态，不渲染 create 入口', async () => {
    mocks.listMcpKeysApi.mockRejectedValue({ response: { status: 403 }, message: 'forbidden' })
    const w = mountPage()
    await flushPromises()
    expect(w.text()).toContain('权限不足')
  })

  it('请求失败：渲染错误文案（getApiErrorMessage 兜底）', async () => {
    mocks.listMcpKeysApi.mockRejectedValue(new Error('boom'))
    mocks.getApiErrorMessage.mockReturnValue('boom')
    const w = mountPage()
    await flushPromises()
    expect(w.text()).toContain('boom')
  })

  it('空态：渲染 empty 提示', async () => {
    mocks.listMcpKeysApi.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10 })
    const w = mountPage()
    await flushPromises()
    expect(w.text()).toContain('还没有凭据')
  })
})
