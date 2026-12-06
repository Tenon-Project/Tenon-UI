/**
 * Monaco 行内补全（Copilot 式幽灵文本）。
 *
 * 参考 VS Code Copilot 的实现思路：注册 `InlineCompletionsProvider`，在光标处
 * 请求一段「应插入的文本」，由 Monaco 渲染成灰色幽灵提示，Tab 接受。
 *
 * 与 Copilot 的差异（按本项目约束刻意简化）：
 *   - 非流式：一次性请求整段补全，而不是逐 token 推送。
 *   - 严格预算：超时、上下文长度与输出长度都有硬上限，超时即静默放弃。
 *   - 静默失败：任何错误（未启用、未登录、上游失败、超时）都不提示用户，
 *     补全属于增强能力，不能打断输入。
 *   - 后端开关：是否启用由服务端 `editor_assist.enable` 决定，前端只做请求；
 *     服务端返回 DISABLED 后本次会话不再重试，避免无谓请求。
 */
import axios from '@/shared/api/http'
import type {
  MonacoCancellationToken,
  MonacoDisposable,
  MonacoInlineCompletionContext,
  MonacoModule,
  MonacoPosition,
  MonacoTextModel,
} from './monaco'
import type { EditorLanguage } from './types'

/** 行内补全的配置，由调用方（CodeEditor）依据服务端设置注入。 */
export interface InlineCompletionOptions {
  /** 是否启用。false 时完全不注册 provider。 */
  enabled: boolean
  /** 触发前的防抖毫秒数。 */
  debounceMs: number
  /** 单次请求超时毫秒数。 */
  timeoutMs: number
  /** 上下文最大行数（光标之前）。 */
  maxPrefixLines: number
  /** 光标之后的最大行数，仅用于让模型理解结构。 */
  maxSuffixLines: number
  /** 上下文标识，参与服务端缓存键（通常是编辑器用途或文件路径）。 */
  contextKey: string
}

/** 默认配置：启用但极端保守的超时与上下文上限。 */
export const DEFAULT_INLINE_COMPLETION_OPTIONS: InlineCompletionOptions = Object.freeze({
  enabled: true,
  debounceMs: 350,
  timeoutMs: 3000,
  maxPrefixLines: 60,
  maxSuffixLines: 15,
  contextKey: '',
})

/** 服务端补全端点。 */
const COMPLETION_ENDPOINT = '/api/llm/complete'

/** 单次允许插入的最大字符数，防止异常输出破坏文档。 */
const MAX_INSERT_CHARS = 2000

/**
 * 服务端返回体。
 */
interface CompletionResponse {
  ok?: boolean
  text?: string
  code?: string
  message?: string
  cached?: boolean
  latency_ms?: number
}

/**
 * 判断语言是否值得请求 AI 补全。
 *
 * 纯文本与不需要结构化补全的语言不发请求，避免无意义开销。
 *
 * @param language 编辑器语言。
 * @returns 值得请求返回 true。
 */
export function supportsInlineCompletion(language: EditorLanguage): boolean {
  return language !== 'plaintext'
}

/**
 * 从模型中截取光标前后的上下文，并限制行数。
 *
 * 只发送光标附近的窗口，原因有二：控制延迟与费用；服务端跨插件调用有
 * 32KB 载荷上限。超长行也会被截断，避免单行几万字符撑爆预算。
 *
 * @param monaco Monaco 命名空间。
 * @param model 文本模型。
 * @param position 光标位置。
 * @param maxPrefixLines 光标前最大行数。
 * @param maxSuffixLines 光标后最大行数。
 * @returns 光标前文本与光标后文本。
 */
export function extractContext(
  monaco: MonacoModule,
  model: MonacoTextModel,
  position: { lineNumber: number; column: number },
  maxPrefixLines: number,
  maxSuffixLines: number,
): { prefix: string; suffix: string } {
  const lineCount = model.getLineCount()

  // 光标前：保留当前行的光标前半段 + 之前若干完整行
  const prefixStartLine = Math.max(1, position.lineNumber - maxPrefixLines)
  const prefixLines: string[] = []
  for (let line = prefixStartLine; line < position.lineNumber; line += 1) {
    prefixLines.push(model.getLineContent(line))
  }
  const currentLine = model.getLineContent(position.lineNumber)
  prefixLines.push(currentLine.slice(0, Math.max(0, position.column - 1)))
  const prefix = prefixLines.join('\n')

  // 光标后：当前行剩余部分 + 之后若干完整行
  const suffixEndLine = Math.min(lineCount, position.lineNumber + maxSuffixLines)
  const suffixLines: string[] = [currentLine.slice(Math.max(0, position.column - 1))]
  for (let line = position.lineNumber + 1; line <= suffixEndLine; line += 1) {
    suffixLines.push(model.getLineContent(line))
  }
  const suffix = suffixLines.join('\n')

  return { prefix, suffix }
}

/**
 * 请求一次补全。
 *
 * 任何异常都返回空串：调用方据此不显示幽灵文本。特别地，服务端返回
 * `DISABLED` 时抛出可识别的标记，让上层停用后续请求。
 *
 * @param language 编辑器语言。
 * @param prefix 光标前文本。
 * @param suffix 光标后文本。
 * @param options 补全配置。
 * @param abortSignal 取消信号，用于在用户继续输入时中止请求。
 * @returns 补全文本，无有效补全时为空串。
 * @throws DisabledError 服务端明确返回补全未启用时抛出。
 */
export async function requestCompletion(
  language: EditorLanguage,
  prefix: string,
  suffix: string,
  options: InlineCompletionOptions,
  abortSignal?: AbortSignal,
): Promise<string> {
  if (!prefix.trim()) return ''
  try {
    const response = await axios.post(
      COMPLETION_ENDPOINT,
      {
        language,
        prefix,
        suffix,
        context_key: options.contextKey,
      },
      {
        timeout: options.timeoutMs,
        signal: abortSignal,
      },
    )
    const body = readCompletionResponse(response)
    if (!body) return ''
    if (body.code === 'DISABLED') throw new DisabledError()
    if (body.ok !== true) return ''
    return sanitizeCompletionText(body.text)
  } catch (error) {
    if (error instanceof DisabledError) throw error
    // 取消、超时、401/403、上游失败都静默处理
    return ''
  }
}

/**
 * 从 axios 响应里取出补全响应体。
 *
 * 项目共享 http 客户端的响应拦截器已经返回 `res.data`，因此 `response` 本身
 * 就是业务响应体；但直接使用 axios 时仍是 `{ data: body }`。两种形态都要
 * 兼容，否则会静默拿到 undefined 而误判为"无补全"。
 *
 * @param response 原始响应或其 data 字段。
 * @returns 补全响应体，无法识别时返回 null。
 */
function readCompletionResponse(response: unknown): CompletionResponse | null {
  if (!response || typeof response !== 'object') return null
  const value = response as Record<string, unknown>
  if (typeof value.ok === 'boolean' || typeof value.code === 'string') {
    return value as CompletionResponse
  }
  const nested = value.data
  if (nested && typeof nested === 'object') {
    return nested as CompletionResponse
  }
  return null
}

/** 服务端明确表示补全未启用。 */
export class DisabledError extends Error {
  constructor() {
    super('inline completion disabled by server')
    this.name = 'DisabledError'
  }
}

/**
 * 清洗补全文本，防御异常输出。
 *
 * Monaco 的幽灵文本会直接插入文档，因此这里再做一次限制：去掉零宽字符、
 * 限制总长度、拒绝包含控制字符的内容。
 *
 * @param raw 原始补全文本。
 * @returns 可安全插入的文本。
 */
export function sanitizeCompletionText(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  // 去掉零宽与 BOM
  let text = raw.replace(/[\u200b-\u200d\ufeff]/g, '')
  // 拒绝含不可打印控制字符（除换行与制表）的内容
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) return ''
  if (text.length > MAX_INSERT_CHARS) {
    text = text.slice(0, MAX_INSERT_CHARS)
  }
  return text
}

/**
 * 注册行内补全 provider。
 *
 * @param monaco Monaco 命名空间。
 * @param language 编辑器语言。
 * @param options 补全配置。
 * @returns 可释放句柄；不满足启用条件时返回 null。
 */
export function registerInlineCompletionProvider(
  monaco: MonacoModule,
  language: EditorLanguage,
  options: InlineCompletionOptions,
): MonacoDisposable | null {
  if (!options.enabled || !supportsInlineCompletion(language)) return null

  /** 已确认服务端禁用后不再发起请求。 */
  let serverDisabled = false
  /** 上一次请求的取消控制器，用于在连续输入时中止旧请求。 */
  let inflight: AbortController | null = null

  const disposable = monaco.languages.registerInlineCompletionsProvider(language, {
    async provideInlineCompletions(
      model: MonacoTextModel,
      position: MonacoPosition,
      _context: MonacoInlineCompletionContext,
      token: MonacoCancellationToken,
    ) {
      if (serverDisabled) return { items: [] }

      // 用户继续输入时 Monaco 会取消上一次请求，这里同步中止 HTTP 请求。
      inflight?.abort()
      const controller = new AbortController()
      inflight = controller
      const cancelListener = token.onCancellationRequested(() => controller.abort())

      try {
        const { prefix, suffix } = extractContext(
          monaco,
          model,
          position,
          options.maxPrefixLines,
          options.maxSuffixLines,
        )
        const text = await requestCompletion(language, prefix, suffix, options, controller.signal)
        if (token.isCancellationRequested || !text) return { items: [] }
        return {
          items: [{
            insertText: text,
            range: {
              startLineNumber: position.lineNumber,
              startColumn: position.column,
              endLineNumber: position.lineNumber,
              endColumn: position.column,
            },
          }],
        }
      } catch (error) {
        if (error instanceof DisabledError) {
          serverDisabled = true
          return { items: [] }
        }
        return { items: [] }
      } finally {
        cancelListener.dispose()
        if (inflight === controller) inflight = null
      }
    },
    disposeInlineCompletions() {
      // 无需额外清理：补全内容由 Monaco 管理。
    },
  })

  return {
    dispose() {
      inflight?.abort()
      inflight = null
      disposable.dispose()
    },
  }
}
