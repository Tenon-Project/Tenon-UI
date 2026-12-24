/**
 * 插件宿主代码编辑器组件。
 *
 * 插件前端通过 `vue3-sfc-loader` 在浏览器里运行时编译，模块缓存只认精确的
 * 裸模块名，无法直接依赖 `monaco-editor` 或它的任何子路径。因此代码编辑能力
 * 由宿主以组件形式提供：插件只需 `import { PluginCodeEditor } from
 * '@tenon/plugin-ui'`，自身不必声明前端依赖，源码里也不需要出现编辑器库名。
 */
import { defineComponent, h, type PropType } from 'vue'

import CodeEditor from '@/components/editor/CodeEditor.vue'
import { detectLanguageFromPath } from '@/shared/editor/languages'
import { loadMonaco } from '@/shared/editor/monaco'

/** 插件可用的编辑器语言白名单，与宿主编辑器支持的语言保持一致。 */
const PLUGIN_EDITOR_LANGUAGES = [
  'plaintext',
  'shell',
  'bat',
  'powershell',
  'json',
  'yaml',
  'dockerfile',
  'python',
  'javascript',
  'typescript',
  'markdown',
  'ini',
  'xml',
  'html',
  'css',
  'sql',
  'go',
  'java',
  'c',
  'cpp',
  'requirements',
  'known-hosts',
  'regex-list',
] as const

/** 插件可用的编辑器语言。 */
type PluginEditorLanguage = (typeof PLUGIN_EDITOR_LANGUAGES)[number]

/**
 * 规范化语言标识，不在白名单内时回退纯文本。
 *
 * @param value 语言标识。
 * @returns 白名单内的语言。
 */
export function normalizePluginEditorLanguage(value: string): PluginEditorLanguage {
  return (PLUGIN_EDITOR_LANGUAGES as readonly string[]).includes(value)
    ? (value as PluginEditorLanguage)
    : 'plaintext'
}

/** 使用宿主已有的文件名规则识别受支持的编辑器语言。 */
export function detectPluginEditorLanguage(path: string): PluginEditorLanguage {
  return normalizePluginEditorLanguage(detectLanguageFromPath(path))
}

type PreviewTokenKind = 'plain' | 'keyword' | 'builtin' | 'string' | 'comment' | 'number' | 'key' | 'decorator' | 'heading'
interface PreviewToken { text: string; kind: PreviewTokenKind }

function previewTokenKind(type: string): PreviewTokenKind {
  const category = type.split('.')[0]
  if (category === 'keyword' || category === 'operator') return 'keyword'
  if (category === 'type' || category === 'predefined') return 'builtin'
  if (category === 'string' || category === 'regexp') return 'string'
  if (category === 'comment') return 'comment'
  if (category === 'number') return 'number'
  if (category === 'attribute' || category === 'tag' || category === 'key') return 'key'
  if (category === 'annotation' || category === 'metatag') return 'decorator'
  return 'plain'
}

/** 返回有界的文本 token，而非可执行 HTML；插件复用宿主 Monaco 词法。 */
export async function tokenizePluginCodeLines(lines: readonly string[], language: string): Promise<PreviewToken[][] | null> {
  const id = normalizePluginEditorLanguage(language)
  if (id === 'plaintext' || lines.length > 2000 || lines.some(line => line.length > 1000)) return null
  const { monaco } = await loadMonaco()
  // colorize 公开 API 等待按需语言注册。只请求空文本，不使用其 HTML。
  await monaco.editor.colorize('', id, {})
  const rows = monaco.editor.tokenize(lines.join('\n'), id)
  if (rows.length !== lines.length) return null
  return rows.map((tokens, index) => {
    const line = lines[index]
    if (!tokens.length) return [{ text: line, kind: 'plain' }]
    return tokens.map((token, i) => ({ text: line.slice(token.offset, tokens[i+1]?.offset ?? line.length), kind: previewTokenKind(token.type) }))
  })
}

/** 编辑器组件的公共 props 定义。 */
const commonProps = {
  /** 编辑器内容。 */
  modelValue: { type: String, default: '' },
  /** 是否只读。 */
  readOnly: { type: Boolean, default: false },
  /** 是否允许 AI 行内补全。 */
  inlineCompletion: { type: Boolean, default: true },
  /** 标签文案。 */
  label: { type: String, default: '' },
  /** 固定高度。 */
  height: { type: [Number, String] as PropType<number | string>, default: 180 },
  /** 外部错误信息。 */
  errorMessages: { type: Array as PropType<string[]>, default: () => [] },
} as const

/**
 * 从 Vue 的 update 事件里解出字符串值。
 *
 * 组件既可能直接抛字符串（`update:modelValue`），也可能抛完整 payload，
 * 这里统一取出模型值，避免插件侧拿到对象。
 *
 * @param event 原始事件参数。
 * @returns 编辑器文本。
 */
function readEmittingValue(event: unknown): string {
  if (typeof event === 'string') return event
  if (event && typeof event === 'object' && 'modelValue' in event) {
    return String((event as { modelValue?: unknown }).modelValue ?? '')
  }
  return ''
}

/** 编辑器组件的 props 形态。 */
interface PluginEditorProps {
  modelValue: string
  language?: string
  readOnly: boolean
  inlineCompletion: boolean
  label: string
  height: number | string
  errorMessages: string[]
}

/**
 * 生成指定语言固定的编辑器组件。
 *
 * @param name 组件名。
 * @param fixedLanguage 固定语言，为空时使用 props.language。
 * @returns 组件定义。
 */
function createEditorComponent(name: string, fixedLanguage?: PluginEditorLanguage) {
  const props = fixedLanguage
    ? commonProps
    : { ...commonProps, language: { type: String, default: 'plaintext' } }
  return defineComponent({
    name,
    props,
    emits: ['update:modelValue'],
    setup(rawProps, { emit }) {
      const propsValue = rawProps as unknown as PluginEditorProps
      return () => {
        const language = fixedLanguage
          ?? normalizePluginEditorLanguage(String(propsValue.language ?? 'plaintext'))
        return h(CodeEditor, {
          modelValue: propsValue.modelValue,
          language,
          readOnly: propsValue.readOnly,
          inlineCompletion: propsValue.inlineCompletion,
          label: propsValue.label,
          height: propsValue.height,
          errorMessages: propsValue.errorMessages,
          'onUpdate:modelValue': (value: string) => emit('update:modelValue', readEmittingValue(value)),
        })
      }
    },
  })
}

/** 通用代码编辑器，语言由调用方声明。 */
export const PluginCodeEditor = createEditorComponent('PluginCodeEditor')

/** JSON 专用编辑器。 */
export const PluginJsonEditor = createEditorComponent('PluginJsonEditor', 'json')

/** YAML 专用编辑器。 */
export const PluginYamlEditor = createEditorComponent('PluginYamlEditor', 'yaml')
