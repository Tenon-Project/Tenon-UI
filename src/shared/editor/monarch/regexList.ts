/**
 * 逐行正则列表的 Monarch 词法与编译校验。
 *
 * 终端审计的警告/危险/禁止命令列表（`terminal_audit.*_command_list`）
 * 在服务端按行 `re.match` 使用，因此每一非空行都是一条独立正则。
 * 编辑器在此提前提示编译失败的行。
 */
import type { EditorDiagnostic } from '../types'

/**
 * 校验逐行正则列表，标记无法编译的行。
 *
 * 与服务端 `split("\n")` 的解析方式保持一致：空行与 `#` 开头的行忽略。
 *
 * @param value 多行正则文本。
 * @returns 诊断列表。
 */
export function validateRegexList(value: string): EditorDiagnostic[] {
  const diagnostics: EditorDiagnostic[] = []
  const lines = String(value ?? '').split('\n')

  lines.forEach((raw, index) => {
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith('#')) return
    try {
      // 与服务端 re.match 对齐：Python 与 JS 的语法在常见子集上一致。
      new RegExp(trimmed)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      diagnostics.push({
        startLineNumber: index + 1,
        startColumn: 1,
        endLineNumber: index + 1,
        endColumn: raw.length + 1,
        message: `正则无法编译：${reason}`,
        severity: 'error',
      })
    }
  })

  return diagnostics
}

/** 正则列表的语言配置。 */
export const regexListConfiguration = {
  comments: { lineComment: '#' },
  brackets: [['(', ')'], ['[', ']'], ['{', '}']] as [string, string][],
  autoClosingPairs: [
    { open: '(', close: ')' },
    { open: '[', close: ']' },
    { open: '{', close: '}' },
  ],
}

/** 正则列表的 Monarch 词法定义。 */
export const regexListLanguage = {
  defaultToken: '',
  tokenPostfix: '.regexlist',
  tokenizer: {
    root: [
      [/^\s*#.*$/, 'comment'],
      [/^\s*$/, ''],
      [/\\[dDsSwWbBnrtfv0]/, 'keyword.escape'],
      [/\\[.*+?^${}()|[\]\\/]/, 'keyword.escape'],
      [/[()[\]{}]/, 'delimiter.bracket'],
      [/[|^$.*+?]/, 'operator'],
      [/[a-zA-Z0-9_]+/, 'string'],
      [/./, ''],
    ],
  },
}
