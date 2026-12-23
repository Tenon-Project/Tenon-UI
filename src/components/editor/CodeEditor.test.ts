import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

/**
 * CodeEditor 的 Monaco 交互测试。
 *
 * 用最小可用的 monaco 桩替代真实编辑器，验证组件职责：
 * 懒加载、模型生命周期、内容双向绑定、诊断标记、只读与加载失败降级。
 */
const monacoStub = vi.hoisted(() => {
  const state: {
    createModelCalls: { value: string; language: string; uri: string }[]
    models: { uri: string; value: string; disposed: boolean; setValue: (v: string) => void; getValue: () => string }[]
    markers: { owner: string; count: number }[]
    themes: string[]
    inlineProviders: string[]
    changeHandler: (() => void) | null
    blurHandler: (() => void) | null
  } = {
    createModelCalls: [],
    models: [],
    markers: [],
    themes: [],
    inlineProviders: [],
    changeHandler: null,
    blurHandler: null,
  }

  const makeEditor = () => ({
    onDidChangeModelContent: (handler: () => void) => {
      state.changeHandler = handler
      return { dispose: () => { state.changeHandler = null } }
    },
    onDidBlurEditorText: (handler: () => void) => {
      state.blurHandler = handler
      return { dispose: () => { state.blurHandler = null } }
    },
    updateOptions: () => undefined,
    layout: () => undefined,
    dispose: () => undefined,
    focus: () => undefined,
    trigger: () => undefined,
  })

  const monaco = {
    Uri: { parse: (value: string) => value },
    MarkerSeverity: { Error: 8, Warning: 4, Info: 2 },
    editor: {
      createModel: (value: string, language: string, uri: string) => {
        state.createModelCalls.push({ value, language, uri })
        const model = {
          uri,
          value,
          disposed: false,
          setValue(next: string) { model.value = next },
          getValue: () => model.value,
          getWordUntilPosition: () => ({ startColumn: 1, endColumn: 1 }),
          dispose: () => { model.disposed = true },
        }
        state.models.push(model)
        return model
      },
      create: () => makeEditor(),
      setModelMarkers: (_model: unknown, owner: string, markers: unknown[]) => {
        state.markers.push({ owner, count: markers.length })
      },
      setTheme: (name: string) => { state.themes.push(name) },
      setModelLanguage: () => undefined,
      defineTheme: () => undefined,
    },
    languages: {
      register: () => undefined,
      setLanguageConfiguration: () => undefined,
      setMonarchTokensProvider: () => undefined,
      setModelLanguage: () => undefined,
      registerCompletionItemProvider: () => ({ dispose: () => undefined }),
      registerInlineCompletionsProvider: (language: string) => {
        state.inlineProviders.push(language)
        return {
          dispose: () => {
            const index = state.inlineProviders.lastIndexOf(language)
            if (index >= 0) state.inlineProviders.splice(index, 1)
          },
        }
      },
      CompletionItemKind: { Function: 3, Keyword: 14, Variable: 5 },
    },
  }
  return { state, monaco }
})

const loadMonacoMock = vi.hoisted(() => vi.fn())
const loadInlineCompletionOptionsMock = vi.hoisted(() => vi.fn())

vi.mock('@/shared/editor/monaco', async () => {
  const actual = await vi.importActual<typeof import('@/shared/editor/monaco')>('@/shared/editor/monaco')
  return { ...actual, loadMonaco: loadMonacoMock }
})

vi.mock('@/shared/editor/inlineCompletionConfig', () => ({
  loadInlineCompletionOptions: loadInlineCompletionOptionsMock,
  resetInlineCompletionOptionsCache: () => undefined,
}))

import CodeEditor from '@/components/editor/CodeEditor.vue'

describe('CodeEditor', () => {
  beforeEach(() => {
    monacoStub.state.createModelCalls.length = 0
    monacoStub.state.models.length = 0
    monacoStub.state.markers.length = 0
    monacoStub.state.themes.length = 0
    monacoStub.state.inlineProviders.length = 0
    monacoStub.state.changeHandler = null
    monacoStub.state.blurHandler = null
    loadMonacoMock.mockReset()
    loadInlineCompletionOptionsMock.mockReset()
    loadInlineCompletionOptionsMock.mockResolvedValue({
      enabled: false,
      debounceMs: 350,
      timeoutMs: 3000,
      maxPrefixLines: 60,
      maxSuffixLines: 15,
      contextKey: '',
    })
    loadMonacoMock.mockResolvedValue({ monaco: monacoStub.monaco, yaml: null })
  })

  it('文件编辑器禁用 AI 补全时不会读取服务配置或注册 provider', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: 'a: 1', language: 'yaml', inlineCompletion: false } })
    await flushPromises()
    expect(loadInlineCompletionOptionsMock).not.toHaveBeenCalled()
    expect(monacoStub.state.inlineProviders).toHaveLength(0)
    wrapper.unmount()
  })

  it('挂载后创建带语言的模型', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: 'echo hi', language: 'shell' } })
    await flushPromises()
    expect(monacoStub.state.createModelCalls).toHaveLength(1)
    expect(monacoStub.state.createModelCalls[0]).toMatchObject({ value: 'echo hi', language: 'shell' })
  })

  it('JSON Schema 关联时模型语言为 json 且 URI 含 Schema 标识', async () => {
    const wrapper = mount(CodeEditor, {
      props: { modelValue: '{}', language: 'json', schemaId: 'playbook-params' },
    })
    await flushPromises()
    const call = monacoStub.state.createModelCalls[0]
    expect(call.language).toBe('json')
    expect(call.uri).toContain('playbook-params')
  })

  it('内容变更向外抛出 update:modelValue', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: 'a' } })
    await flushPromises()
    const model = monacoStub.state.models[0]
    model.value = 'ab'
    monacoStub.state.changeHandler?.()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['ab'])
  })

  it('外部 modelValue 变化同步进模型', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: 'a' } })
    await flushPromises()
    await wrapper.setProps({ modelValue: 'changed' })
    expect(monacoStub.state.models[0].value).toBe('changed')
  })

  it('外部值未变化时不重写模型', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: 'same' } })
    await flushPromises()
    const model = monacoStub.state.models[0]
    const setValueSpy = vi.spyOn(model, 'setValue')
    await wrapper.setProps({ modelValue: 'same' })
    expect(setValueSpy).not.toHaveBeenCalled()
  })

  it('本地校验把错误写入 marker', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: '{bad', language: 'json' } })
    await flushPromises()
    expect(monacoStub.state.markers.some((item) => item.count > 0)).toBe(true)
  })

  it('来源为 regex-list 时标记非法正则', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: 'rm -rf [', language: 'regex-list' } })
    await flushPromises()
    const validationEvents = wrapper.emitted('validation-change')
    expect(validationEvents).toBeTruthy()
    const payload = validationEvents?.[0]?.[0] as { hasError: boolean }
    expect(payload.hasError).toBe(true)
  })

  it('只读时创建编辑器后仍可渲染', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: 'x', readOnly: true } })
    await flushPromises()
    expect(wrapper.find('.code-editor__frame').exists()).toBe(true)
  })

  it('Monaco 加载失败时显示重试入口', async () => {
    loadMonacoMock.mockRejectedValue(new Error('chunk load failed'))
    const wrapper = mount(CodeEditor, { props: { modelValue: '' } })
    await flushPromises()
    expect(wrapper.find('.code-editor__overlay--failed').exists()).toBe(true)
    expect(wrapper.find('.code-editor__retry').exists()).toBe(true)
  })

  it('卸载时释放模型', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: 'x' } })
    await flushPromises()
    const model = monacoStub.state.models[0]
    wrapper.unmount()
    expect(model.disposed).toBe(true)
  })

  it('接受 errorMessages 并在页脚展示', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: '', errorMessages: ['后端拒绝'] } })
    await flushPromises()
    expect(wrapper.text()).toContain('后端拒绝')
  })

  it('暴露 setValue / insertText / focus 契约', async () => {
    const wrapper = mount(CodeEditor, { props: { modelValue: '' } })
    await flushPromises()
    const exposed = wrapper.vm as unknown as {
      setValue: (value: string) => void
      insertText: (text: string) => void
      focus: () => void
      layout: () => void
      getEditor: () => unknown
    }
    expect(typeof exposed.setValue).toBe('function')
    expect(typeof exposed.insertText).toBe('function')
    expect(typeof exposed.focus).toBe('function')
    expect(typeof exposed.layout).toBe('function')
    exposed.setValue('next')
    expect(monacoStub.state.models[0].value).toBe('next')
  })

  it('服务端未启用补全时不注册行内补全 provider', async () => {
    loadInlineCompletionOptionsMock.mockResolvedValue({
      enabled: false,
      debounceMs: 350,
      timeoutMs: 3000,
      maxPrefixLines: 60,
      maxSuffixLines: 15,
      contextKey: '',
    })
    mount(CodeEditor, { props: { modelValue: 'x', language: 'shell' } })
    await flushPromises()
    expect(monacoStub.state.inlineProviders).toHaveLength(0)
  })

  it('服务端启用补全时按当前语言注册行内补全 provider', async () => {
    loadInlineCompletionOptionsMock.mockResolvedValue({
      enabled: true,
      debounceMs: 350,
      timeoutMs: 3000,
      maxPrefixLines: 60,
      maxSuffixLines: 15,
      contextKey: '',
    })
    mount(CodeEditor, { props: { modelValue: 'x', language: 'shell' } })
    await flushPromises()
    expect(monacoStub.state.inlineProviders).toContain('shell')
  })

  it('只读编辑器不注册行内补全 provider', async () => {
    loadInlineCompletionOptionsMock.mockResolvedValue({
      enabled: true,
      debounceMs: 350,
      timeoutMs: 3000,
      maxPrefixLines: 60,
      maxSuffixLines: 15,
      contextKey: '',
    })
    mount(CodeEditor, { props: { modelValue: 'x', language: 'shell', readOnly: true } })
    await flushPromises()
    expect(monacoStub.state.inlineProviders).toHaveLength(0)
  })

  it('切换语言时重建行内补全 provider', async () => {
    loadInlineCompletionOptionsMock.mockResolvedValue({
      enabled: true,
      debounceMs: 350,
      timeoutMs: 3000,
      maxPrefixLines: 60,
      maxSuffixLines: 15,
      contextKey: '',
    })
    const wrapper = mount(CodeEditor, { props: { modelValue: 'x', language: 'shell' } })
    await flushPromises()
    expect(monacoStub.state.inlineProviders).toEqual(['shell'])

    await wrapper.setProps({ language: 'bat' })
    await flushPromises()
    expect(monacoStub.state.inlineProviders).toEqual(['bat'])
  })
})
