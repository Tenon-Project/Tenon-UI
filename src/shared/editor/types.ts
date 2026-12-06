/**
 * 代码编辑器共享类型定义。
 *
 * 这里的类型同时被宿主页面与插件 SDK 包装组件使用，因此不依赖
 * monaco-editor 的具体类型，避免插件侧被迫引入 monaco 的类型包。
 */

/** 编辑器支持的语言标识。值即 Monaco 的 languageId。 */
export type EditorLanguage =
  | 'plaintext'
  | 'shell'
  | 'bat'
  | 'powershell'
  | 'json'
  | 'yaml'
  | 'dockerfile'
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'markdown'
  | 'ini'
  | 'xml'
  | 'html'
  | 'css'
  | 'sql'
  | 'go'
  | 'java'
  | 'c'
  | 'cpp'
  | 'requirements'
  | 'known-hosts'
  | 'regex-list'

/** 编辑器配色主题名。跟随 Vuetify 明暗自动切换。 */
export type EditorThemeName = 'tenon-light' | 'tenon-dark'

/** 单条编辑器诊断信息，与 Monaco IMarkerData 的关键字段保持一致。 */
export interface EditorDiagnostic {
  /** 起始行号，从 1 开始。 */
  startLineNumber: number
  /** 起始列号，从 1 开始。 */
  startColumn: number
  /** 结束行号，从 1 开始。 */
  endLineNumber: number
  /** 结束列号，从 1 开始。 */
  endColumn: number
  /** 面向用户的中文/本地化提示。 */
  message: string
  /** 严重级别。 */
  severity: 'error' | 'warning' | 'info'
}

/**
 * 后端实时校验策略名。
 *
 * 使用字符串而非函数，是为了让插件侧只能引用注册好的策略，
 * 不能在运行时注入任意请求逻辑。
 */
export type RemoteValidationStrategy = 'shell-command' | 'docker-daemon-config'

/** 一次后端校验的结果。 */
export interface RemoteValidationResult {
  /** 诊断列表，空数组代表通过。 */
  diagnostics: EditorDiagnostic[]
  /** 校验不可用时的提示（权限不足不产生提示）。 */
  unavailableReason?: string
}

/**
 * 业务 JSON Schema 标识。
 *
 * 与 `schemas/index.ts` 中的注册键一一对应。
 */
export type EditorSchemaId =
  | 'playbook-params'
  | 'playbook-params-override'
  | 'federation-strategy'
  | 'group-rule'
  | 'drift-probe-config'
  | 'maintenance-selector'
  | 'patch-baseline-rules'
  | 'vulnerability-config'
  | 'plugin-devtools-payload'
  | 'docker-daemon'
  | 'docker-compose'

/** 编辑器只读或可编辑状态。 */
export type EditorReadOnly = boolean
