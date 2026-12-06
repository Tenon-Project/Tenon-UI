/**
 * 本地结构化校验器。
 *
 * 这些校验不依赖网络，在每次输入时即时执行：正则列表可否编译、
 * known_hosts 结构、requirements 行语法、JSON/YAML 可解析性。
 */
import { validateKnownHosts } from '../monarch/knownHosts'
import { validateRegexList } from '../monarch/regexList'
import { validateRequirements } from '../monarch/requirements'
import type { EditorDiagnostic, EditorLanguage } from '../types'

/**
 * 校验 JSON 文本能否解析，并把解析失败的位置转成诊断。
 *
 * 浏览器 `JSON.parse` 的错误信息包含位置（位置为 0 基），
 * 这里换算成行列号，若无法解析出位置则退化为第 1 行提示。
 *
 * @param value JSON 文本。
 * @returns 诊断列表。
 */
export function validateJsonSyntax(value: string): EditorDiagnostic[] {
  const text = String(value ?? '').trim()
  if (!text) return []
  try {
    JSON.parse(text)
    return []
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const position = extractJsonErrorPosition(message)
    const { line, column } = positionToLineColumn(String(value ?? ''), position)
    return [{
      startLineNumber: line,
      startColumn: column,
      endLineNumber: line,
      endColumn: column + 1,
      message: `JSON 语法错误：${message}`,
      severity: 'error',
    }]
  }
}

/**
 * 从 JSON.parse 错误信息中提取字符偏移。
 *
 * @param message 错误信息。
 * @returns 0 基字符偏移，提取失败返回 0。
 */
function extractJsonErrorPosition(message: string): number {
  const match = /position\s+(\d+)/i.exec(message)
  if (!match) return 0
  const parsed = Number(match[1])
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

/**
 * 把字符偏移换算为 1 基行列号。
 *
 * @param text 原文。
 * @param position 0 基字符偏移。
 * @returns 行列号。
 */
export function positionToLineColumn(text: string, position: number): { line: number; column: number } {
  const limit = Math.min(Math.max(position, 0), text.length)
  let line = 1
  let column = 1
  for (let index = 0; index < limit; index += 1) {
    if (text[index] === '\n') {
      line += 1
      column = 1
    } else {
      column += 1
    }
  }
  return { line, column }
}

/**
 * 按语言选择本地校验器。
 *
 * @param language 语言标识。
 * @param value 编辑器文本。
 * @returns 诊断列表；无对应校验器时返回空数组。
 */
export function runLocalValidation(language: EditorLanguage, value: string): EditorDiagnostic[] {
  switch (language) {
    case 'regex-list':
      return validateRegexList(value)
    case 'known-hosts':
      return validateKnownHosts(value)
    case 'requirements':
      return validateRequirements(value)
    case 'json':
      return validateJsonSyntax(value)
    default:
      return []
  }
}
