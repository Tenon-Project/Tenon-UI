/**
 * 设置项 LLM 智能补充辅助函数。
 *
 * 复用全站统一的 `/api/llm/complete` 端点（与 Monaco 行内补全同源），
 * 供设置中心文本、代码、标签与键值对等字段按需调用；未启用 LLM 或超时时
 * 优雅降级返回错误原因，绝不抛未捕获异常打断表单编辑。
 */
import http from '@/shared/api/http'

export interface SettingLlmAssistRequest {
  /** 字段标识（如 `section.field`），作为服务端缓存上下文键。 */
  fieldKey: string
  /** 字段显示名称。 */
  fieldLabel: string
  /** 当前已输入的值。 */
  currentValue: string
  /** 期望生成的语言类型（plaintext / json / yaml / shell 等）。 */
  language?: string
  /** 可选引导提示词（由 schema 的 `ui.llm_assist.prompt` 提供）。 */
  prompt?: string
  /** 同分区其他字段的脱敏上下文摘要（不包含敏感密钥）。 */
  contextSummary?: string
  /** 超时毫秒数，默认 8000ms。 */
  timeoutMs?: number
}

export interface SettingLlmAssistResult {
  ok: boolean
  text: string
  code?: string
  message?: string
}

const LLM_COMPLETE_ENDPOINT = '/api/llm/complete'
const MAX_RESULT_CHARS = 4000

/**
 * 请求服务端 LLM 为设置字段补充或生成建议值。
 */
export async function requestSettingLlmAssist(
  req: SettingLlmAssistRequest,
): Promise<SettingLlmAssistResult> {
  const controller = new AbortController()
  const timeoutMs = Math.max(1000, Math.min(req.timeoutMs ?? 8000, 30000))
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  const prefixParts: string[] = []
  if (req.prompt?.trim()) {
    prefixParts.push(`# 要求: ${req.prompt.trim()}`)
  } else {
    prefixParts.push(`# 请为设置项「${req.fieldLabel || req.fieldKey}」补充合理的配置值`)
  }
  if (req.contextSummary?.trim()) {
    prefixParts.push(`# 相关上下文:\n${req.contextSummary.trim()}`)
  }
  if (req.currentValue) {
    prefixParts.push(req.currentValue)
  }

  try {
    const response = await http.post(
      LLM_COMPLETE_ENDPOINT,
      {
        language: req.language || 'plaintext',
        prefix: prefixParts.join('\n'),
        suffix: '',
        context_key: `setting:${req.fieldKey}`,
      },
      { signal: controller.signal },
    )
    const raw = (response as { data?: unknown })?.data ?? response
    const payload = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const inner = (payload.data && typeof payload.data === 'object' ? payload.data : payload) as Record<string, unknown>
    if (inner.ok === false) {
      return {
        ok: false,
        text: '',
        code: typeof inner.code === 'string' ? inner.code : 'UNAVAILABLE',
        message: typeof inner.message === 'string' ? inner.message : '',
      }
    }
    const text = typeof inner.text === 'string' ? inner.text.slice(0, MAX_RESULT_CHARS).trim() : ''
    if (!text) {
      return { ok: false, text: '', code: 'EMPTY', message: '' }
    }
    return { ok: true, text }
  } catch (error: unknown) {
    const err = error as { name?: string; response?: { data?: { message?: string; code?: string } }; message?: string }
    if (err?.name === 'AbortError' || err?.name === 'CanceledError') {
      return { ok: false, text: '', code: 'TIMEOUT', message: '' }
    }
    return {
      ok: false,
      text: '',
      code: err?.response?.data?.code || 'ERROR',
      message: err?.response?.data?.message || err?.message || '',
    }
  } finally {
    clearTimeout(timer)
  }
}
