/**
 * Monaco 精简入口。
 *
 * `monaco-editor/editor/editor.main` 会注册全部 80+ 种语言定义，产物体积
 * 2.6MB（含 TS/CSS/HTML 语言服务，且会额外产出 6.9MB 的 ts.worker）。
 * 本站只需要 Shell、JSON、YAML、Dockerfile、Python、Markdown、INI 等少数
 * 语言，因此这里手工引入 editor.main 的编辑器功能部分（contrib），跳过其
 * 自带的全语言注册，再按需注册真正用到的语言。
 *
 * 注意：新增语言时需要在下方 LANGUAGE_REGISTRARS 中补充对应 register 模块，
 * 否则该语言会退化为纯文本。
 */
// JSON workerManager imports this contribution bootstrap lazily. Load it before
// StandaloneServices snapshots singleton registrations for the first editor.
import '@monaco-internal/internal/common/workers.js'
import '@monaco-internal/editor/contrib/anchorSelect/browser/anchorSelect.js'
import '@monaco-internal/editor/contrib/bracketMatching/browser/bracketMatching.js'
import '@monaco-internal/editor/contrib/caretOperations/browser/caretOperations.js'
import '@monaco-internal/editor/contrib/caretOperations/browser/transpose.js'
import '@monaco-internal/editor/contrib/clipboard/browser/clipboard.js'
import '@monaco-internal/editor/contrib/codeAction/browser/codeActionContributions.js'
import '@monaco-internal/editor/contrib/comment/browser/comment.js'
import '@monaco-internal/editor/contrib/contextmenu/browser/contextmenu.js'
import '@monaco-internal/editor/contrib/cursorUndo/browser/cursorUndo.js'
import '@monaco-internal/editor/contrib/dnd/browser/dnd.js'
import '@monaco-internal/editor/contrib/documentSymbols/browser/documentSymbols.js'
import '@monaco-internal/editor/contrib/find/browser/findController.js'
import '@monaco-internal/editor/contrib/folding/browser/folding.js'
import '@monaco-internal/editor/contrib/fontZoom/browser/fontZoom.js'
import '@monaco-internal/editor/contrib/format/browser/formatActions.js'
import '@monaco-internal/editor/contrib/gotoError/browser/gotoError.js'
import '@monaco-internal/editor/contrib/hover/browser/hoverContribution.js'
import '@monaco-internal/editor/contrib/inPlaceReplace/browser/inPlaceReplace.js'
import '@monaco-internal/editor/contrib/indentation/browser/indentation.js'
import '@monaco-internal/editor/contrib/inlayHints/browser/inlayHintsContribution.js'
import '@monaco-internal/editor/contrib/inlineCompletions/browser/inlineCompletions.contribution.js'
import '@monaco-internal/editor/contrib/linesOperations/browser/linesOperations.js'
import '@monaco-internal/editor/contrib/linkedEditing/browser/linkedEditing.js'
import '@monaco-internal/editor/contrib/links/browser/links.js'
import '@monaco-internal/editor/contrib/multicursor/browser/multicursor.js'
import '@monaco-internal/editor/contrib/parameterHints/browser/parameterHints.js'
import '@monaco-internal/editor/contrib/rename/browser/rename.js'
import '@monaco-internal/editor/contrib/smartSelect/browser/smartSelect.js'
import '@monaco-internal/editor/contrib/snippet/browser/snippetController2.js'
import '@monaco-internal/editor/contrib/suggest/browser/suggestController.js'
import '@monaco-internal/editor/contrib/suggest/browser/suggestInlineCompletions.js'
import '@monaco-internal/editor/contrib/tokenization/browser/tokenization.js'
import '@monaco-internal/editor/contrib/wordHighlighter/browser/wordHighlighter.js'
import '@monaco-internal/editor/contrib/wordOperations/browser/wordOperations.js'
import '@monaco-internal/editor/contrib/wordPartOperations/browser/wordPartOperations.js'
import '@monaco-internal/editor/browser/coreCommands.js'
import '@monaco-internal/editor/common/standaloneStrings.js'
import '@monaco-internal/base/browser/ui/codicons/codicon/codicon-modifiers.css'

/** 按需注册的语言定义模块。新增语言时在此补充。 */
const LANGUAGE_REGISTRARS: readonly (() => Promise<unknown>)[] = [
  () => import('monaco-editor/languages/definitions/shell/register.js'),
  () => import('monaco-editor/languages/definitions/bat/register.js'),
  () => import('monaco-editor/languages/definitions/powershell/register.js'),
  () => import('monaco-editor/languages/definitions/yaml/register.js'),
  () => import('monaco-editor/languages/definitions/dockerfile/register.js'),
  () => import('monaco-editor/languages/definitions/python/register.js'),
  () => import('monaco-editor/languages/definitions/javascript/register.js'),
  () => import('monaco-editor/languages/definitions/typescript/register.js'),
  () => import('monaco-editor/languages/definitions/markdown/register.js'),
  () => import('monaco-editor/languages/definitions/ini/register.js'),
  () => import('monaco-editor/languages/definitions/xml/register.js'),
  () => import('monaco-editor/languages/definitions/css/register.js'),
  () => import('monaco-editor/languages/definitions/html/register.js'),
  () => import('monaco-editor/languages/definitions/sql/register.js'),
  () => import('monaco-editor/languages/definitions/go/register.js'),
  () => import('monaco-editor/languages/definitions/java/register.js'),
  () => import('monaco-editor/languages/definitions/cpp/register.js'),
]

/**
 * 注册全部按需语言。
 *
 * @returns 全部注册完成后的 Promise。
 */
export async function registerEditorLanguages(): Promise<void> {
  await Promise.all(LANGUAGE_REGISTRARS.map((load) => load()))
}

export {
  CancellationTokenSource,
  Emitter,
  KeyCode,
  KeyMod,
  MarkerSeverity,
  MarkerTag,
  Position,
  Range,
  Selection,
  SelectionDirection,
  Token,
  Uri,
  editor,
  languages,
} from '@monaco-internal/editor/editor.api.js'
