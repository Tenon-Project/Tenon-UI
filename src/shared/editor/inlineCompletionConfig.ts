/**
 * 行内补全的服务端配置读取。
 *
 * 补全是否启用由服务端 `editor_assist.enable` 决定，前端启动后只取一次，
 * 不做轮询。配置读取失败时一律视为未启用——补全是增强能力，不能因为配置
 * 读取失败而影响编辑器基本可用性。
 */
import axios from '@/shared/api/http'
import {
  DEFAULT_INLINE_COMPLETION_OPTIONS,
  type InlineCompletionOptions,
} from './inlineCompletion'

/** 服务端配置响应。 */
interface CompletionConfigResponse {
  enabled?: boolean
  /** 补全超时（秒）。 */
  timeout_s?: number
  max_prefix_lines?: number
  /** 触发延迟（秒）。 */
  debounce_s?: number
}

/** 服务端配置端点。 */
const CONFIG_ENDPOINT = '/api/llm/completion-config'

/** 单例缓存：整个页面生命周期只请求一次。 */
let cachedConfig: Promise<InlineCompletionOptions> | null = null

/**
 * 读取行内补全配置。
 *
 * @param force 是否忽略缓存重新读取。
 * @returns 补全配置；读取失败或未启用时返回 `enabled=false`。
 */
export function loadInlineCompletionOptions(force = false): Promise<InlineCompletionOptions> {
  if (!force && cachedConfig) return cachedConfig
  cachedConfig = (async (): Promise<InlineCompletionOptions> => {
    try {
      const response = await axios.get(CONFIG_ENDPOINT, { timeout: 5000 })
      const body = readConfigResponse(response)
      if (!body || body.enabled !== true) {
        return { ...DEFAULT_INLINE_COMPLETION_OPTIONS, enabled: false }
      }
      return {
        ...DEFAULT_INLINE_COMPLETION_OPTIONS,
        enabled: true,
        // 服务端配置以秒为单位（对人类可读），编辑器内部仍按毫秒计时
        timeoutMs: clampNumber(body.timeout_s, 0.5, 10, DEFAULT_INLINE_COMPLETION_OPTIONS.timeoutMs / 1000, 2) * 1000,
        debounceMs: clampNumber(body.debounce_s, 0.1, 2, DEFAULT_INLINE_COMPLETION_OPTIONS.debounceMs / 1000, 2) * 1000,
        maxPrefixLines: clampNumber(body.max_prefix_lines, 10, 200, DEFAULT_INLINE_COMPLETION_OPTIONS.maxPrefixLines),
      }
    } catch {
      // 未登录、无权限、网络失败都按未启用处理。
      return { ...DEFAULT_INLINE_COMPLETION_OPTIONS, enabled: false }
    }
  })()
  return cachedConfig
}

/**
 * 从 axios 响应里取出配置响应体。
 *
 * 共享 http 客户端的拦截器已返回 `res.data`，因此 response 自身即业务响应体；
 * 直接 axios 时仍是 `{ data: body }`。两种形态都需要兼容。
 *
 * @param response 原始响应或其 data 字段。
 * @returns 配置响应体，无法识别时返回 null。
 */
function readConfigResponse(response: unknown): CompletionConfigResponse | null {
  if (!response || typeof response !== 'object') return null
  const value = response as Record<string, unknown>
  if (typeof value.enabled === 'boolean' || 'timeout_s' in value) {
    return value as CompletionConfigResponse
  }
  const nested = value.data
  if (nested && typeof nested === 'object') {
    return nested as CompletionConfigResponse
  }
  return null
}

/**
 * 把服务端数值收敛到安全区间。
 *
 * @param value 原始值。
 * @param min 最小值。
 * @param max 最大值。
 * @param fallback 非数值时的回退值。
 * @param decimals 保留的小数位数（默认 0，用于秒这类小数单位）。
 * @returns 收敛后的数值。
 */
function clampNumber(value: unknown, min: number, max: number, fallback: number, decimals = 0): number {
  // null / undefined / 空串都应回退到默认值：Number(null) === 0 会被误判成
  // 合法数值再被 clamp 到下限，导致"缺字段"变成"取了最小值"。
  if (value === null || value === undefined || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  const factor = 10 ** decimals
  return Math.min(max, Math.max(min, Math.round(parsed * factor) / factor))
}

/**
 * 清空配置缓存，主要用于测试与设置变更后的重新读取。
 *
 * @returns 无返回值。
 */
export function resetInlineCompletionOptionsCache(): void {
  cachedConfig = null
}
