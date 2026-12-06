/**
 * 代码编辑器共享能力出口。
 *
 * 页面与插件 SDK 只通过这里引用编辑器能力，不直接依赖 monaco-editor。
 */
export type {
  EditorDiagnostic,
  EditorLanguage,
  EditorReadOnly,
  EditorSchemaId,
  EditorThemeName,
  RemoteValidationResult,
  RemoteValidationStrategy,
} from './types'

export {
  detectLanguageFromPath,
  isBuiltinLanguage,
  isCommandLanguage,
  isCustomLanguage,
  supportsSchemaValidation,
} from './languages'
export { buildCommandCompletions, buildShellCompletions, validateShellPairs } from './completion/shellCompletion'
export type { ShellCompletionCandidate } from './completion/shellCompletion'
export { runLocalValidation, validateJsonSyntax, positionToLineColumn } from './validation/localValidators'
export { isKnownValidationStrategy, runRemoteValidation } from './validation/remoteValidation'
export type { RemoteValidationContext } from './validation/remoteValidation'
export { EDITOR_SCHEMAS, getEditorSchema } from './schemas'
export type { EditorSchemaDefinition } from './schemas'
export { EDITOR_THEME_NAMES, buildMonacoTheme, readThemePalette, rgbTripletToHex, themeNameFor } from './theme'
export { buildModelUri, loadMonaco } from './monaco'
export type {
  MonacoBundle,
  MonacoCompletionItem,
  MonacoDisposable,
  MonacoModule,
  MonacoStandaloneEditor,
  MonacoTextModel,
  MonacoYamlHandle,
} from './monaco'
export { useMonacoTheme } from './useMonacoTheme'
export {
  DEFAULT_INLINE_COMPLETION_OPTIONS,
  DisabledError,
  extractContext,
  registerInlineCompletionProvider,
  requestCompletion,
  sanitizeCompletionText,
  supportsInlineCompletion,
} from './inlineCompletion'
export type { InlineCompletionOptions } from './inlineCompletion'
export { loadInlineCompletionOptions, resetInlineCompletionOptionsCache } from './inlineCompletionConfig'
