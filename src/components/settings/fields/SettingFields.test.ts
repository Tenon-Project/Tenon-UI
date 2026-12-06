import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

const httpMock = vi.hoisted(() => ({
  post: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: httpMock,
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}))

import SettingSortableList from './SettingSortableList.vue'
import SettingTagsInput from './SettingTagsInput.vue'
import SettingKeyValueEditor from './SettingKeyValueEditor.vue'
import { requestSettingLlmAssist } from './settingLlmAssist'

const stubs = {
  'v-icon': { template: '<i />' },
  'v-btn': {
    props: ['disabled', 'title'],
    emits: ['click'],
    template: '<button :disabled="disabled" :title="title" @click="$emit(\'click\')"><slot /></button>',
  },
  'v-switch': {
    props: ['modelValue', 'disabled'],
    emits: ['update:modelValue'],
    template: '<input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  'v-text-field': {
    props: ['modelValue', 'placeholder', 'disabled'],
    emits: ['update:modelValue'],
    template: '<input :value="modelValue" :placeholder="placeholder" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-combobox': {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue', 'update:search'],
    template: '<div class="v-combobox-stub" />',
  },
}

describe('settings field widgets', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reorders and adds items in SettingSortableList', async () => {
    const wrapper = mount(SettingSortableList, {
      props: { modelValue: ['first', 'second', 'third'] },
      global: { stubs },
    })

    // Move second item up
    const moveUpButtons = wrapper.findAll('button[title="settings.fieldWidgets.moveUp"]')
    await moveUpButtons[1].trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toEqual(['second', 'first', 'third'])

    // Add a new item
    const input = wrapper.find('.setting-sortable__add input')
    await input.setValue('fourth')
    await wrapper.find('.setting-sortable__add button').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[1]?.[0]).toEqual(['first', 'second', 'third', 'fourth'])
  })

  it('splits pasted multi-line values and deduplicates in SettingTagsInput', async () => {
    const wrapper = mount(SettingTagsInput, {
      props: { modelValue: ['alpha'] },
      global: { stubs },
    })

    await wrapper.find('.v-combobox-stub').trigger('paste', {
      clipboardData: { getData: () => 'beta, alpha\ngamma;delta' },
    })

    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toEqual(['alpha', 'beta', 'gamma', 'delta'])
  })

  it('adds and updates rows in SettingKeyValueEditor', async () => {
    const wrapper = mount(SettingKeyValueEditor, {
      props: { modelValue: { HOST: '127.0.0.1' } },
      global: { stubs },
    })

    await wrapper.find('.setting-kv__footer button').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toEqual({
      HOST: '127.0.0.1',
      key_2: '',
    })
  })

  it('calls /api/llm/complete and handles graceful degradation in requestSettingLlmAssist', async () => {
    httpMock.post.mockResolvedValueOnce({
      data: { ok: true, text: 'https://api.example.com/v1' },
    })
    const okRes = await requestSettingLlmAssist({
      fieldKey: 'base.endpoint',
      fieldLabel: 'Endpoint',
      currentValue: '',
      language: 'plaintext',
    })
    expect(okRes).toEqual({ ok: true, text: 'https://api.example.com/v1' })
    expect(httpMock.post).toHaveBeenCalledWith(
      '/api/llm/complete',
      expect.objectContaining({ context_key: 'setting:base.endpoint' }),
      expect.any(Object),
    )

    httpMock.post.mockResolvedValueOnce({
      data: { ok: false, code: 'DISABLED', message: 'LLM disabled' },
    })
    const disabledRes = await requestSettingLlmAssist({
      fieldKey: 'base.endpoint',
      fieldLabel: 'Endpoint',
      currentValue: '',
    })
    expect(disabledRes).toEqual({ ok: false, text: '', code: 'DISABLED', message: 'LLM disabled' })
  })
})
