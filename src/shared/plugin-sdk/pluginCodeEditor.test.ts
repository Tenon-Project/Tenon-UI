import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import { PluginCodeEditor, PluginJsonEditor, PluginYamlEditor, normalizePluginEditorLanguage } from '@/shared/plugin-sdk/pluginCodeEditor'

// CodeEditor 依赖 Monaco 与 Vuetify，这里只验证插件包装层的 props 契约。
vi.mock('@/components/editor/CodeEditor.vue', () => ({
  default: {
    name: 'CodeEditor',
    props: ['modelValue', 'language', 'readOnly', 'inlineCompletion', 'label', 'height', 'errorMessages'],
    emits: ['update:modelValue'],
    template: '<textarea class="stub-editor" :data-language="language" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
}))

describe('normalizePluginEditorLanguage', () => {
  it('接受白名单内的语言', () => {
    expect(normalizePluginEditorLanguage('json')).toBe('json')
    expect(normalizePluginEditorLanguage('requirements')).toBe('requirements')
    expect(normalizePluginEditorLanguage('known-hosts')).toBe('known-hosts')
    expect(normalizePluginEditorLanguage('regex-list')).toBe('regex-list')
  })

  it('白名单外的语言回退纯文本', () => {
    expect(normalizePluginEditorLanguage('brainfuck')).toBe('plaintext')
    expect(normalizePluginEditorLanguage('')).toBe('plaintext')
  })
})

describe('PluginJsonEditor', () => {
  it('固定使用 json 语言', () => {
    const wrapper = mount(PluginJsonEditor, { props: { modelValue: '{}' } })
    expect(wrapper.find('.stub-editor').attributes('data-language')).toBe('json')
  })

  it('透传只读与错误信息', () => {
    const wrapper = mount(PluginJsonEditor, {
      props: { modelValue: '{}', readOnly: true, errorMessages: ['格式错误'] },
    })
    expect(wrapper.findComponent({ name: 'CodeEditor' }).props('readOnly')).toBe(true)
    expect(wrapper.findComponent({ name: 'CodeEditor' }).props('errorMessages')).toEqual(['格式错误'])
  })

  it('内容变更向上抛出字符串', async () => {
    const wrapper = mount(PluginJsonEditor, { props: { modelValue: '{}' } })
    await wrapper.find('.stub-editor').setValue('{"a":1}')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['{"a":1}'])
  })
})

describe('PluginYamlEditor', () => {
  it('固定使用 yaml 语言', () => {
    const wrapper = mount(PluginYamlEditor, { props: { modelValue: 'a: 1' } })
    expect(wrapper.find('.stub-editor').attributes('data-language')).toBe('yaml')
  })
})

describe('PluginCodeEditor', () => {
  it('语言由调用方声明', () => {
    const wrapper = mount(PluginCodeEditor, { props: { modelValue: 'torch==2.2.2', language: 'requirements' } })
    expect(wrapper.find('.stub-editor').attributes('data-language')).toBe('requirements')
  })

  it('非法语言回退纯文本而不是抛错', () => {
    const wrapper = mount(PluginCodeEditor, { props: { modelValue: '', language: 'not-a-language' } })
    expect(wrapper.find('.stub-editor').attributes('data-language')).toBe('plaintext')
  })

  it('未声明语言时回退纯文本', () => {
    const wrapper = mount(PluginCodeEditor, { props: { modelValue: '' } })
    expect(wrapper.find('.stub-editor').attributes('data-language')).toBe('plaintext')
  })

  it('支持指定文件编辑器禁用 AI 补全，同时保持其它编辑器默认开启', () => {
    const local = mount(PluginCodeEditor, { props: { modelValue: 'a: 1', language: 'yaml', inlineCompletion: false } })
    expect(local.findComponent({ name: 'CodeEditor' }).props('inlineCompletion')).toBe(false)
    const standard = mount(PluginCodeEditor, { props: { modelValue: 'a: 1', language: 'yaml' } })
    expect(standard.findComponent({ name: 'CodeEditor' }).props('inlineCompletion')).toBe(true)
  })
  it('默认高度为 180', () => {
    const wrapper = mount(PluginCodeEditor, { props: { modelValue: '' } })
    expect(wrapper.findComponent({ name: 'CodeEditor' }).props('height')).toBe(180)
  })
})
