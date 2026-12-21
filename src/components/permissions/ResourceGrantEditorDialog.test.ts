import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  updateGrant: vi.fn(),
  createGrant: vi.fn(),
  getUserListPageApi: vi.fn(),
  listGroups: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string) => key,
    te: (key: string) => key.startsWith('permission.'),
    locale: { value: 'zh-CN' },
  }),
}))

vi.mock('@/shared/api/users', () => ({
  getUserListPageApi: mocks.getUserListPageApi,
}))

vi.mock('@/shared/api/permission', () => ({
  default: {
    listGroups: mocks.listGroups,
  },
}))

vi.mock('@/shared/api/resourceGrants', () => ({
  default: {
    updateGrant: mocks.updateGrant,
    createGrant: mocks.createGrant,
  },
}))

import ResourceGrantEditorDialog from './ResourceGrantEditorDialog.vue'

const stubs = {
  'v-dialog': { props: ['modelValue'], template: '<section v-if="modelValue"><slot /></section>' },
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<h2><slot /></h2>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-alert': { template: '<div role="alert"><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-expansion-panels': { template: '<div><slot /></div>' },
  'v-expansion-panel': { template: '<div><slot /></div>' },
  'v-expansion-panel-text': { template: '<div><slot /></div>' },
  'v-switch': { props: ['modelValue'], template: '<input type="checkbox" :checked="modelValue" />' },
  'v-select': { template: '<div data-testid="select"><slot /></div>' },
  'v-autocomplete': {
    props: ['modelValue', 'items', 'label', 'disabled'],
    emits: ['update:modelValue', 'update:search'],
    template: '<div data-testid="principal-autocomplete" :data-disabled="String(disabled)">{{ JSON.stringify(items) }}</div>',
  },
  'v-tooltip': {
    props: ['text'],
    template: '<span :data-tooltip="text"><slot name="activator" :props="{}" /></span>',
  },
  'v-list-item': { template: '<div><slot /></div>' },
  'v-text-field': {
    props: ['modelValue', 'type', 'label', 'errorMessages'],
    emits: ['update:modelValue'],
    template: `<label>
      <input
        :type="type || 'text'"
        :value="modelValue"
        :data-label="label"
        @input="$emit('update:modelValue', $event.target.value)"
      />
      <span v-if="errorMessages" data-testid="field-error">{{ errorMessages }}</span>
    </label>`,
  },
  'v-btn': {
    props: ['loading'],
    emits: ['click'],
    template: '<button type="button" :disabled="loading" @click="$emit(\'click\')"><slot /></button>',
  },
}

const BASE_GRANT = {
  id: 'grant-1',
  principalType: 'user' as const,
  principalId: 7,
  principalName: 'ops-user',
  scopeType: 'node' as const,
  scopeId: 'node-123',
  effect: 'allow' as const,
  roleTemplateKey: 'node_viewer',
  roleTemplateName: '节点只读',
  permissionCodes: [],
  scheduleEnabled: false,
  weekdays: 127,
  startTime: null,
  endTime: null,
  expiresAt: '2026-07-14T12:34:56.789Z',
  note: '',
}

function mountDialog(overrides: Record<string, unknown> = {}) {
  return mount(ResourceGrantEditorDialog, {
    props: {
      modelValue: true,
      scopeType: 'node' as const,
      scopeId: 'node-123',
      editingGrant: { ...BASE_GRANT, ...overrides } as never,
      templates: [{ key: 'node_viewer', name: '节点只读', scopeKind: 'node', permissionCodes: [] }] as never,
      catalog: [],
    },
    global: { stubs, mocks: { $t: (key: string) => key } },
  })
}

const saveButton = (wrapper: ReturnType<typeof mountDialog>) => (
  wrapper.findAll('button').filter((button) => button.text() === 'common.actions.save')[0]
)

describe('ResourceGrantEditorDialog expiry handling', () => {
  const originalTimeZone = process.env.TZ

  afterEach(() => {
    mocks.updateGrant.mockReset()
    mocks.createGrant.mockReset()
    mocks.getUserListPageApi.mockReset()
    mocks.listGroups.mockReset()
    if (originalTimeZone === undefined) delete process.env.TZ
    else process.env.TZ = originalTimeZone
  })

  it('keeps the original expiry instant when the field is not edited', async () => {
    mocks.updateGrant.mockResolvedValue({})
    const wrapper = mountDialog()

    // 只改备注，不碰过期时间控件：秒与毫秒不能被 datetime-local 的分钟精度吃掉。
    await wrapper.get('input[data-label="permissionManagement.resourceGrants.noteLabel"]').setValue('临时授权')
    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateGrant).toHaveBeenCalledTimes(1)
    expect(mocks.updateGrant.mock.calls[0][1]).toMatchObject({
      expiresAt: '2026-07-14T12:34:56.789Z',
      note: '临时授权',
    })
  })

  it('blocks saving a local time skipped by the daylight-saving transition', async () => {
    process.env.TZ = 'America/New_York'
    const wrapper = mountDialog({ expiresAt: null })

    // 2026-03-08 02:30 在纽约不存在，静默当成"清空"会让授权变成永久有效。
    await wrapper.get('input[type="datetime-local"]').setValue('2026-03-08T02:30')
    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateGrant).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="field-error"]').text())
      .toBe('permissionManagement.resourceGrants.expiresNonexistent')
  })

  it('saves the picked local time as an explicit instant', async () => {
    process.env.TZ = 'UTC'
    mocks.updateGrant.mockResolvedValue({})
    const wrapper = mountDialog()

    await wrapper.get('input[type="datetime-local"]').setValue('2026-08-01T09:30')
    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateGrant).toHaveBeenCalledTimes(1)
    expect(mocks.updateGrant.mock.calls[0][1]).toMatchObject({
      expiresAt: '2026-08-01T09:30:00.000Z',
    })
  })

  it('clears the expiry only when the user empties the field on purpose', async () => {
    mocks.updateGrant.mockResolvedValue({})
    const wrapper = mountDialog()

    await wrapper.get('input[type="datetime-local"]').setValue('')
    await saveButton(wrapper).trigger('click')
    await flushPromises()

    expect(mocks.updateGrant).toHaveBeenCalledTimes(1)
    expect(mocks.updateGrant.mock.calls[0][1]).toMatchObject({ expiresAt: null })
  })

  it('loads searchable users in autocomplete when creating and preserves fallback label when editing', async () => {
    mocks.getUserListPageApi.mockResolvedValue({
      data: { list: [{ id: 42, userName: 'alice', realName: 'Alice Wang' }] },
    })
    const createWrapper = mount(ResourceGrantEditorDialog, {
      props: {
        modelValue: true,
        scopeType: 'node',
        scopeId: 'node-123',
        editingGrant: null,
        templates: [],
        catalog: [
          {
            code: 'plugin.demo.run',
            moduleId: 'demo',
            categoryId: 'plugin',
            labelKey: '',
            descriptionKey: '',
            labelI18n: { 'zh-CN': '执行示例任务' },
            descriptionI18n: { 'zh-CN': '允许运行示例插件任务' },
            riskLevel: 'write',
            scopes: ['node'],
            defaultResourceRoles: [],
            isPlugin: true,
          },
        ],
      },
      global: { stubs, mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    expect(mocks.getUserListPageApi).toHaveBeenCalled()
    expect(createWrapper.get('[data-testid="principal-autocomplete"]').text()).toContain('alice')

    // 展开细分权限，验证展示的是本地化标签而非裸 code
    const expandBtn = createWrapper.findAll('button').find((b) => b.text() === 'permissionManagement.resourceGrants.expandFineGrained')
    await expandBtn!.trigger('click')
    expect(createWrapper.text()).toContain('执行示例任务')
    expect(createWrapper.find('[data-tooltip="允许运行示例插件任务 (plugin.demo.run)"]').exists()).toBe(true)

    const editWrapper = mountDialog()
    await flushPromises()
    expect(editWrapper.get('[data-testid="principal-autocomplete"]').text()).toContain('ops-user')
  })
})
