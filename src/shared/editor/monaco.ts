/**
 * Monaco 编辑器懒加载入口。
 *
 * 这里是全站唯一 import monaco-editor 的地方，职责：
 *   1. 注册 ESM worker（`?worker` 由 Vite 打包到 /assets）
 *   2. 按需注册宿主自定义语言（requirements / known-hosts / regex-list）
 *   3. 配置 monaco-yaml 并注入业务 JSON Schema
 *   4. 定义亮/暗两套主题
 *
 * 多次调用 `loadMonaco()` 共享同一个 Promise，保证幂等。
 */
import type * as MonacoApi from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker.js?worker'
import YamlWorker from 'monaco-yaml/yaml.worker?worker'
import { buildMonacoTheme, themeNameFor } from './theme'
import { withYamlWorker } from './monacoYamlWorker'
import { EDITOR_SCHEMAS, getEditorSchema } from './schemas'
import { knownHostsConfiguration, knownHostsLanguage } from './monarch/knownHosts'
import { regexListConfiguration, regexListLanguage } from './monarch/regexList'
import { requirementsConfiguration, requirementsLanguage } from './monarch/requirements'
import type { EditorLanguage, EditorSchemaId } from './types'

/** 供外部使用的 Monaco 命名空间类型。 */
export type MonacoModule = typeof MonacoApi

/** Monaco 文本模型类型别名，供组件避免直接依赖 monaco-editor 类型包。 */
export type MonacoTextModel = MonacoApi.editor.ITextModel

/** Monaco 独立编辑器类型别名。 */
export type MonacoStandaloneEditor = MonacoApi.editor.IStandaloneCodeEditor

/** Monaco 可释放句柄类型别名。 */
export type MonacoDisposable = MonacoApi.IDisposable

/** Monaco 补全项类型别名。 */
export type MonacoCompletionItem = MonacoApi.languages.CompletionItem
export type MonacoPosition = MonacoApi.Position
export type MonacoCancellationToken = MonacoApi.CancellationToken
export type MonacoInlineCompletionContext = MonacoApi.languages.InlineCompletionContext

/** Monaco 的加载结果：命名空间实例。 */
export interface MonacoBundle {
  /** monaco 命名空间，可直接 `monaco.editor.create`。 */
  monaco: MonacoModule
  /** monaco-yaml 的配置对象，用于后续更新 Schema 关联。 */
  yaml: MonacoYamlHandle | null
}

/** monaco-yaml 配置实例的最小接口。 */
export interface MonacoYamlHandle {
  update: (options: Record<string, unknown>) => Promise<undefined>
  dispose: () => void
}

/** 已注册的自定义语言标识，避免重复注册。 */
const registeredCustomLanguages = new Set<string>()

/** 已声明过的 Schema URI，避免重复向 JSON/ YAML 语言服务注册。 */
const registeredSchemaUris = new Set<string>()

/** 单例加载 Promise。 */
let monacoLoadPromise: Promise<MonacoBundle> | null = null

/**
 * 安装 worker 工厂。
 *
 * Vite 的 `?worker` 导入返回 Worker 构造函数，这里按语言 label 分派。
 * 任何构造失败都回退到基础 editor worker，保证编辑器至少能编辑。
 *
 * @returns 无返回值。
 */
function installWorkerFactory(): void {
  const globalScope = self as unknown as { MonacoEnvironment?: unknown }
  if (globalScope.MonacoEnvironment) return
  globalScope.MonacoEnvironment = {
    getWorker(_workerId: string, label: string): Worker {
      try {
        if (label === 'json') return new JsonWorker()
        if (label === 'yaml') return new YamlWorker()
        return new EditorWorker()
      } catch {
        return new EditorWorker()
      }
    },
  }
}

/**
 * 注册宿主自定义语言（Monaco 没有内置词法的语言）。
 *
 * @param monaco Monaco 命名空间。
 * @returns 无返回值。
 */
function registerCustomLanguages(monaco: MonacoModule): void {
  const definitions: { id: EditorLanguage; configuration: unknown; language: unknown }[] = [
    { id: 'requirements', configuration: requirementsConfiguration, language: requirementsLanguage },
    { id: 'known-hosts', configuration: knownHostsConfiguration, language: knownHostsLanguage },
    { id: 'regex-list', configuration: regexListConfiguration, language: regexListLanguage },
  ]
  for (const definition of definitions) {
    if (registeredCustomLanguages.has(definition.id)) continue
    monaco.languages.register({ id: definition.id })
    monaco.languages.setLanguageConfiguration(
      definition.id,
      definition.configuration as Parameters<typeof monaco.languages.setLanguageConfiguration>[1],
    )
    monaco.languages.setMonarchTokensProvider(
      definition.id,
      definition.language as Parameters<typeof monaco.languages.setMonarchTokensProvider>[1],
    )
    registeredCustomLanguages.add(definition.id)
  }
}

/**
 * 把业务 Schema 声明给 JSON 语言服务。
 *
 * Monaco 0.57 把 `monaco.languages.json` 标为 deprecated，改为从
 * json feature 的 contribution 直接导入 `jsonDefaults`。
 *
 * @returns 无返回值。
 */
async function registerJsonSchemas(): Promise<void> {
  const { jsonDefaults } = await import('monaco-editor/language/json/monaco.contribution')
  const schemas = Object.values(EDITOR_SCHEMAS).filter((entry) => entry.language === 'json')
  jsonDefaults.setDiagnosticsOptions({
    validate: true,
    allowComments: false,
    schemas: schemas.map((entry) => ({
      uri: entry.uri,
      fileMatch: [entry.uri],
      schema: entry.schema,
    })),
    enableSchemaRequest: false,
  })
  for (const entry of schemas) registeredSchemaUris.add(entry.uri)
}

/**
 * 配置 monaco-yaml 并声明业务 YAML Schema。
 *
 * @param monaco Monaco 命名空间。
 * @returns 配置实例，失败返回 null。
 */
async function configureYaml(monaco: MonacoModule): Promise<MonacoYamlHandle | null> {
  try {
    const { configureMonacoYaml } = await import('monaco-yaml')
    const schemas = Object.values(EDITOR_SCHEMAS).filter((entry) => entry.language === 'yaml')
    const instance = configureMonacoYaml(withYamlWorker(monaco, () => new YamlWorker()) as never, {
      enableSchemaRequest: false,
      validate: true,
      completion: true,
      hover: true,
      schemas: schemas.map((entry) => ({
        uri: entry.uri,
        fileMatch: [entry.uri],
        schema: entry.schema,
      })),
    })
    return instance as unknown as MonacoYamlHandle
  } catch {
    return null
  }
}

/**
 * 定义亮/暗两套 Monaco 主题。
 *
 * @param monaco Monaco 命名空间。
 * @returns 无返回值。
 */
function defineThemes(monaco: MonacoModule): void {
  for (const dark of [false, true]) {
    monaco.editor.defineTheme(
      themeNameFor(dark),
      buildMonacoTheme(dark) as Parameters<typeof monaco.editor.defineTheme>[1],
    )
  }
}

/**
 * 懒加载 Monaco 并完成一次性初始化。
 *
 * @returns Monaco 命名空间与 monaco-yaml 实例。
 */
export function loadMonaco(): Promise<MonacoBundle> {
  if (monacoLoadPromise) return monacoLoadPromise
  monacoLoadPromise = (async (): Promise<MonacoBundle> => {
    installWorkerFactory()
    // 使用精简入口：编辑器功能齐全，但只注册本站用到的语言，
    // 避免 editor.main 连带打包 TS/CSS/HTML 语言服务与 6.9MB 的 ts.worker。
    const entry = await import('./monacoEntry') as unknown as MonacoModule & {
      registerEditorLanguages: () => Promise<void>
    }
    await entry.registerEditorLanguages()
    const monaco = entry as unknown as MonacoModule
    // JSON 语言服务不随入口自动注册，需显式加载其 contribution。
    await registerJsonSchemas()
    registerCustomLanguages(monaco)
    defineThemes(monaco)
    const yaml = await configureYaml(monaco)
    return { monaco, yaml }
  })().catch((error) => {
    // 加载失败时清空单例，允许重试。
    monacoLoadPromise = null
    throw error
  })
  return monacoLoadPromise
}

/**
 * 为某个模型生成用于 fileMatch 的稳定 URI。
 *
 * Schema 通过 fileMatch 精确匹配模型 URI，因此同一编辑器实例的 URI 必须
 * 包含 schemaId 才可能命中。这里生成的虚拟路径被用作模型 URI。
 *
 * @param schemaId Schema 注册键。
 * @param instanceKey 实例唯一键，区分同页多个编辑器。
 * @returns 供 createModel 使用的 URI 字符串。
 */
export function buildModelUri(schemaId: EditorSchemaId | null | undefined, instanceKey: string): string {
  const entry = getEditorSchema(schemaId)
  const safeKey = String(instanceKey || '').replace(/[^A-Za-z0-9._-]/g, '-') || 'editor'
  if (entry) {
    const filename = entry.uri.split('/').pop() || 'schema.json'
    const separator = filename.lastIndexOf('.')
    const base = separator > 0 ? filename.slice(0, separator) : filename
    const extension = separator > 0 ? filename.slice(separator) : '.json'
    return `${entry.uri.replace(/\/[^/]+$/, '')}/${base}-${safeKey}${extension}`
  }
  return `inmemory://tenon/model/${safeKey}`
}
