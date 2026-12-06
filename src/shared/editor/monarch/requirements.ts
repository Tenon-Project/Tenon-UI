/**
 * requirements.txt 的 Monarch 词法与语法校验。
 *
 * 覆盖 pip 需求行的主要形态：
 *   - 包名 + 可选 extras + 版本约束（==、>=、<=、~=、!=、<、>、===）
 *   - 环境标记（`; python_version >= "3.9"`）
 *   - 直接引用（`pkg @ https://...`）
 *   - 选项行（`-r`、`-c`、`--index-url` 等）
 *   - 注释与空行
 *
 * 校验只标记明显不合语法的行，不做包名存在性判断。
 */
import type { EditorDiagnostic } from '../types'

/** 合法的包名（PEP 508 name），允许 extras 与版本约束。 */
const PACKAGE_LINE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*(\[[A-Za-z0-9._,\s-]+\])?\s*(===|==|~=|!=|<=|>=|<|>)\s*[A-Za-z0-9.*+!_-]+(\s*,\s*(===|==|~=|!=|<=|>=|<|>)\s*[A-Za-z0-9.*+!_-]+)*(\s*;\s*.+)?$/

/** 直接 URL 引用行：`pkg @ https://...` 或裸 URL。 */
const DIRECT_REFERENCE_RE = /^([A-Za-z0-9][A-Za-z0-9._-]*(\[[^\]]+\])?\s*@\s*)?(https?|file):\/\/\S+$/

/** pip 选项行。 */
const OPTION_LINE_RE = /^(-r|--requirement|-c|--constraint|--index-url|-i|--extra-index-url|--no-index|--find-links|-f|--trusted-host|--pre|--no-deps|--only-binary|--no-binary|--prefer-binary|--require-hashes|--hash)(\s+\S+)*$/

/** 是否为可忽略行（空行或整行注释）。 */
export function isIgnorableLine(line: string): boolean {
  const trimmed = line.trim()
  return trimmed === '' || trimmed.startsWith('#')
}

/**
 * 校验 requirements 文本，返回不合语法的行。
 *
 * @param value requirements.txt 全文。
 * @returns 诊断列表。
 */
export function validateRequirements(value: string): EditorDiagnostic[] {
  const diagnostics: EditorDiagnostic[] = []
  const lines = String(value ?? '').split('\n')
  lines.forEach((raw, index) => {
    if (isIgnorableLine(raw)) return
    const line = raw.split(' #')[0].trim()
    if (!line) return
    if (OPTION_LINE_RE.test(line)) return
    if (DIRECT_REFERENCE_RE.test(line)) return
    if (PACKAGE_LINE_RE.test(line)) return
    if (line.includes(' ')) {
      const firstToken = line.split(/\s+/)[0]
      if (firstToken && /^[A-Za-z0-9][A-Za-z0-9._-]*(\[[^\]]+\])?$/.test(firstToken)) {
        diagnostics.push({
          startLineNumber: index + 1,
          startColumn: 1,
          endLineNumber: index + 1,
          endColumn: raw.length + 1,
          message: '版本约束或环境标记格式不正确',
          severity: 'warning',
        })
        return
      }
    }
    diagnostics.push({
      startLineNumber: index + 1,
      startColumn: 1,
      endLineNumber: index + 1,
      endColumn: raw.length + 1,
      message: '无法识别的依赖行，应为“包名==版本”或 pip 选项',
      severity: 'warning',
    })
  })
  return diagnostics
}

/** requirements.txt 的语言配置。 */
export const requirementsConfiguration = {
  comments: { lineComment: '#' },
  brackets: [['[', ']']] as [string, string][],
  autoClosingPairs: [
    { open: '[', close: ']' },
  ],
}

/** requirements.txt 的 Monarch 词法定义。 */
export const requirementsLanguage = {
  defaultToken: '',
  tokenPostfix: '.requirements',
  tokenizer: {
    root: [
      [/^\s*#.*$/, 'comment'],
      [/^(\s*)(-r|-c|--requirement|--constraint)(\s+)(\S+)/, ['', 'keyword', '', 'string']],
      [/^(\s*)(--[a-z-]+|-[if])(\s+\S+)*/, 'keyword'],
      [/^(\s*)([A-Za-z0-9][A-Za-z0-9._-]*)(\[)([A-Za-z0-9._,\s-]+)(\])/, ['', 'type.identifier', 'delimiter.bracket', 'variable.parameter', 'delimiter.bracket']],
      [/^(\s*)([A-Za-z0-9][A-Za-z0-9._-]*)/, ['', 'type.identifier']],
      [/(===|==|~=|!=|<=|>=|<|>)/, 'operator'],
      [/[A-Za-z0-9.*+!_-]+/, 'number'],
      [/;/, 'delimiter'],
      [/[a-zA-Z_][a-zA-Z0-9_]*/, 'variable'],
      [/"[^"]*"/, 'string'],
      [/'[^']*'/, 'string'],
      [/(https?|file):\/\/\S+/, 'string.link'],
    ],
  },
}
