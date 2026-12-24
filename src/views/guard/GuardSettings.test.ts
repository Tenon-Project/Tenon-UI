import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const api = vi.hoisted(() => ({
  guardApplyPreset: vi.fn(),
  guardPolicies: vi.fn(),
  guardPresetDiff: vi.fn(),
  guardPresets: vi.fn(),
  guardRuntimeSettings: vi.fn(),
  guardSavePolicy: vi.fn(),
  guardUpdateRuntimeSettings: vi.fn(),
  listLlmProviders: vi.fn(),
  listLlmProviderModels: vi.fn(),
}))

vi.mock('@/shared/api/guard', () => ({
  guardApplyPreset: api.guardApplyPreset,
  guardPolicies: api.guardPolicies,
  guardPresetDiff: api.guardPresetDiff,
  guardPresets: api.guardPresets,
  guardRuntimeSettings: api.guardRuntimeSettings,
  guardSavePolicy: api.guardSavePolicy,
  guardUpdateRuntimeSettings: api.guardUpdateRuntimeSettings,
}))

vi.mock('@/shared/api/llm_providers', () => ({
  listLlmProviders: api.listLlmProviders,
  listLlmProviderModels: api.listLlmProviderModels,
}))

vi.mock('@/shared/api/node_group', () => ({
  default: { getNodeGroupListApi: vi.fn().mockResolvedValue({ data: { list: [] } }) },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn(), showInfo: vi.fn() },
}))

import GuardSettings from './GuardSettings.vue'

const VSelectStub = {
  name: 'VSelect',
  inheritAttrs: false,
  props: {
    modelValue: { type: [String, Number], default: '' },
    items: { type: Array, default: () => [] },
    label: { type: String, default: '' },
    disabled: { type: Boolean, default: false },
    hint: { type: String, default: '' },
    noDataText: { type: String, default: '' },
    errorMessages: { type: [String, Array], default: '' },
  },
  emits: ['update:modelValue', 'update:menu'],
  template: `
    <label class="v-select-stub">
      <span class="v-select-stub__label">{{ label }}</span>
      <select v-bind="$attrs" :value="modelValue" :disabled="disabled" @change="$emit('update:modelValue', $event.target.value)">
        <option v-for="item in items" :key="item.value" :value="item.value">{{ item.title }}</option>
      </select>
      <span v-if="hint" class="v-select-stub__hint">{{ hint }}</span>
      <span v-if="errorMessages" class="v-select-stub__error">{{ errorMessages }}</span>
      <span v-if="noDataText" class="v-select-stub__empty">{{ noDataText }}</span>
    </label>
  `,
}

const VSwitchStub = {
  name: 'VSwitch',
  inheritAttrs: false,
  props: { modelValue: { type: Boolean, default: false }, label: { type: String, default: '' } },
  emits: ['update:modelValue'],
  template: '<label><input v-bind="$attrs" type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />{{ label }}</label>',
}

const VTextFieldStub = {
  name: 'VTextField',
  inheritAttrs: false,
  props: { modelValue: { type: [String, Number], default: '' }, label: { type: String, default: '' } },
  emits: ['update:modelValue'],
  template: '<label><span>{{ label }}</span><input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" /></label>',
}

const stubs = {
  'v-container': { template: '<div><slot /></div>' },
  'v-alert': { template: '<div><slot /></div>' },
  'v-skeleton-loader': { template: '<div />' },
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<h2><slot /></h2>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-form': {
    emits: ['submit'],
    template: '<form @submit.prevent="$emit(\'submit\', $event)"><slot /></form>',
  },
  'v-spacer': { template: '<span />' },
  'v-divider': { template: '<hr />' },
  'v-btn': {
    props: ['disabled', 'loading', 'type'],
    emits: ['click'],
    template: '<button :type="type || \'button\'" :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
  'v-select': VSelectStub,
  'v-autocomplete': { template: '<div><slot /></div>' },
  'v-switch': VSwitchStub,
  'v-text-field': VTextFieldStub,
  'v-table': { template: '<table><slot /></table>' },
  'v-dialog': { props: ['modelValue'], template: '<div v-if="modelValue" class="v-dialog"><slot /></div>' },
  'v-icon': { template: '<i />' },
}

function runtimeSettings(overrides: Record<string, unknown> = {}) {
  return {
    preset: 'personal',
    receipt_ttl_seconds: 120,
    challenge_ttl_seconds: 600,
    offline_ticket_ttl_seconds: 900,
    cooldown_default_seconds: 10,
    personal_approval_force_mfa: false,
    agent_risk_bump: false,
    grant_suggest_threshold: 3,
    nudge_interval_minutes: 30,
    daily_digest_time: '09:00',
    approval_backend: 'builtin',
    approval_backend_by_kind: {},
    shell_danger_command_mode: 'ai',
    shell_ai_enabled: true,
    shell_ai_connector: 'llama-swap',
    shell_ai_model: 'deepseek-flash',
    shell_ai_threshold: 0.6,
    shell_ai_timeout_s: 8,
    ...overrides,
  }
}

const mountedWrappers: Array<ReturnType<typeof mount>> = []

function mountSettings() {
  const wrapper = mount(GuardSettings, {
    global: {
      plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
      stubs,
    },
  })
  mountedWrappers.push(wrapper)
  return wrapper
}

function findInputByLabel(wrapper: ReturnType<typeof mount>, label: string) {
  const labelNode = wrapper.findAll('label').find((node) => node.text().includes(label))
  expect(labelNode, `未找到字段: ${label}`).toBeDefined()
  return labelNode!.find('input')
}

afterEach(() => {
  for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount()
})

describe('GuardSettings AI semantic assessment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.guardRuntimeSettings.mockResolvedValue(runtimeSettings())
    api.guardPresets.mockResolvedValue({ current: 'personal', items: [{ id: 'personal' }] })
    api.guardPolicies.mockResolvedValue({ items: [], kinds: [] })
    api.guardUpdateRuntimeSettings.mockImplementation(async (payload: Record<string, unknown>) => ({
      ...runtimeSettings(),
      ...payload,
    }))
    api.listLlmProviders.mockResolvedValue([
      { value: 'llama-swap', title: 'llama-swap', enabled: true, model_count: 2 },
      { value: 'deepseek', title: 'DeepSeek', enabled: true, model_count: 1 },
    ])
    api.listLlmProviderModels.mockImplementation(async (providerKey: string) => (
      providerKey === 'deepseek'
        ? [{ value: 'deepseek-chat', title: 'DeepSeek Chat', context_window: 64000 }]
        : [{ value: 'deepseek-flash', title: 'DeepSeek Flash', context_window: 128000 }]
    ))
  })

  it('renders provider and model as linked dropdowns instead of free-text inputs', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    expect(api.listLlmProviders).toHaveBeenCalledTimes(1)
    expect(api.listLlmProviderModels).toHaveBeenCalledWith('llama-swap')

    const providerSelect = wrapper.find('[data-test="ai-provider-select"]')
    const modelSelect = wrapper.find('[data-test="ai-model-select"]')
    expect(providerSelect.exists()).toBe(true)
    expect(modelSelect.exists()).toBe(true)
    expect(providerSelect.findAll('option').map((option) => option.text())).toEqual(['llama-swap', 'DeepSeek'])
    expect(modelSelect.findAll('option').map((option) => option.text())).toEqual(['DeepSeek Flash'])
    expect((providerSelect.element as HTMLSelectElement).value).toBe('llama-swap')
    expect((modelSelect.element as HTMLSelectElement).value).toBe('deepseek-flash')
  })

  it('clears the selected model and reloads the catalog when provider changes', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    await wrapper.find('[data-test="ai-provider-select"]').setValue('deepseek')
    await flushPromises()

    expect(api.listLlmProviderModels).toHaveBeenLastCalledWith('deepseek')
    const modelSelect = wrapper.find('[data-test="ai-model-select"]')
    expect(modelSelect.findAll('option').map((option) => option.text())).toEqual(['DeepSeek Chat'])
    expect((modelSelect.element as HTMLSelectElement).value).toBe('')
  })

  it('saves the selected provider and model together', async () => {
    const wrapper = mountSettings()
    await flushPromises()

    await wrapper.find('[data-test="ai-provider-select"]').setValue('deepseek')
    await flushPromises()
    await wrapper.find('[data-test="ai-model-select"]').setValue('deepseek-chat')

    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const dialog = wrapper.find('.v-dialog')
    expect(dialog.exists()).toBe(true)

    const stepUpInput = findInputByLabel(wrapper, '二次验证码')
    await stepUpInput.setValue('123456')
    const confirmButton = dialog.findAll('button').find((button) => button.text() === '确定')
    expect(confirmButton).toBeDefined()
    await confirmButton!.trigger('click')
    await flushPromises()

    expect(api.guardUpdateRuntimeSettings).toHaveBeenCalledTimes(1)
    expect(api.guardUpdateRuntimeSettings).toHaveBeenCalledWith(expect.objectContaining({
      shell_ai_connector: 'deepseek',
      shell_ai_model: 'deepseek-chat',
      step_up_code: '123456',
    }))
  })

  it('shows the personal approval MFA switch off by default and saves it with step-up', async () => {
    const wrapper = mountSettings()
    await flushPromises()
    const toggle = wrapper.find('[data-test="personal-approval-force-mfa"]')
    expect((toggle.element as HTMLInputElement).checked).toBe(false)
    await toggle.setValue(true)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    await findInputByLabel(wrapper, '二次验证码').setValue('123456')
    const confirmButton = wrapper.find('.v-dialog').findAll('button').find((button) => button.text() === '确定')
    await confirmButton!.trigger('click')
    await flushPromises()
    expect(api.guardUpdateRuntimeSettings).toHaveBeenCalledWith(expect.objectContaining({
      personal_approval_force_mfa: true,
      step_up_code: '123456',
    }))
  })

  it('hides provider and model selects until AI semantic assessment is enabled', async () => {
    api.guardRuntimeSettings.mockResolvedValue(runtimeSettings({ shell_ai_enabled: false }))
    const wrapper = mountSettings()
    await flushPromises()

    expect(api.listLlmProviders).not.toHaveBeenCalled()
    expect(wrapper.find('[data-test="ai-provider-select"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="ai-model-select"]').exists()).toBe(false)

    const switchInput = findInputByLabel(wrapper, '启用 AI 语义评估')
    await switchInput.setValue(true)
    await flushPromises()

    expect(api.listLlmProviders).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-test="ai-provider-select"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="ai-model-select"]').exists()).toBe(true)
  })

  it('refreshes provider and model options when the dropdown menu opens', async () => {
    const wrapper = mountSettings()
    await flushPromises()
    expect(api.listLlmProviders).toHaveBeenCalledTimes(1)

    api.listLlmProviders.mockResolvedValueOnce([
      { value: 'llama-swap', title: 'llama-swap', enabled: true, model_count: 2 },
      { value: 'deepseek', title: 'DeepSeek', enabled: true, model_count: 1 },
      { value: 'fresh', title: 'Fresh Provider', enabled: true, model_count: 1 },
    ])

    const selectStubs = wrapper.findAllComponents({ name: 'VSelect' })
    const providerSelect = selectStubs.find((item) => item.props('label') === 'AI 评估供应商')
    const modelSelect = selectStubs.find((item) => item.props('label') === 'AI 评估模型')
    expect(providerSelect, '供应商下拉桩').toBeDefined()
    expect(modelSelect, '模型下拉桩').toBeDefined()

    providerSelect!.vm.$emit('update:menu', true)
    await flushPromises()
    expect(api.listLlmProviders).toHaveBeenCalledTimes(2)
    expect(providerSelect!.findAll('option').map((option) => option.text())).toContain('Fresh Provider')

    const modelSelectBefore = wrapper.find('[data-test="ai-model-select"]')
    expect((modelSelectBefore.element as HTMLSelectElement).value).toBe('deepseek-flash')

    api.listLlmProviderModels.mockResolvedValueOnce([
      { value: 'deepseek-flash', title: 'DeepSeek Flash', context_window: 128000 },
      { value: 'deepseek-reasoner', title: 'DeepSeek Reasoner', context_window: 128000 },
    ])
    modelSelect!.vm.$emit('update:menu', true)
    await flushPromises()
    expect(api.listLlmProviderModels).toHaveBeenLastCalledWith('llama-swap')
    const modelSelectAfter = wrapper.find('[data-test="ai-model-select"]')
    expect(modelSelectAfter.findAll('option').map((option) => option.text())).toContain('DeepSeek Reasoner')
    expect((modelSelectAfter.element as HTMLSelectElement).value).toBe('deepseek-flash')
  })

  it('clears the selected model when the model select emits null', async () => {
    const wrapper = mountSettings()
    await flushPromises()
    expect((wrapper.find('[data-test="ai-model-select"]').element as HTMLSelectElement).value).toBe('deepseek-flash')

    const selectStubs = wrapper.findAllComponents({ name: 'VSelect' })
    const modelSelect = selectStubs.find((item) => item.props('label') === 'AI 评估模型')
    expect(modelSelect, '模型下拉桩').toBeDefined()
    modelSelect!.vm.$emit('update:modelValue', null)
    await flushPromises()

    expect((wrapper.find('[data-test="ai-model-select"]').element as HTMLSelectElement).value).toBe('')

    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const dialog = wrapper.find('.v-dialog')
    expect(dialog.exists()).toBe(true)
    await findInputByLabel(wrapper, '二次验证码').setValue('123456')
    await dialog.findAll('button').find((button) => button.text() === '确定')!.trigger('click')
    await flushPromises()
    expect(api.guardUpdateRuntimeSettings).toHaveBeenCalledWith(expect.objectContaining({
      shell_ai_connector: 'llama-swap',
      shell_ai_model: '',
    }))
  })

  it('keeps the saved provider/model visible and shows load errors', async () => {
    api.listLlmProviders.mockRejectedValueOnce(new Error('providers unavailable'))
    api.listLlmProviderModels.mockRejectedValueOnce(new Error('models unavailable'))
    const wrapper = mountSettings()
    await flushPromises()

    const providerSelect = wrapper.find('[data-test="ai-provider-select"]')
    const modelSelect = wrapper.find('[data-test="ai-model-select"]')
    expect(providerSelect.element.closest('label')?.textContent ?? '').toContain('providers unavailable')
    expect(modelSelect.element.closest('label')?.textContent ?? '').toContain('models unavailable')
    expect((providerSelect.element as HTMLSelectElement).value).toBe('llama-swap')
    expect((modelSelect.element as HTMLSelectElement).value).toBe('deepseek-flash')
  })
})
