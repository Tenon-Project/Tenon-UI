/**
 * 后端实时校验策略。
 *
 * 编辑器的 `remoteValidation` prop 传策略名，这里用显式注册表映射到具体实现，
 * 不做运行时反射或动态导入，插件侧也无法注入自定义请求逻辑。
 *
 * 约定：
 *   - 403 视为无权限，静默跳过（不暴露权限细节）
 *   - 其他失败返回 unavailableReason，UI 提示"在线校验暂不可用"但不阻塞提交
 */
import axios from '@/shared/api/http'
import type { EditorDiagnostic, RemoteValidationResult, RemoteValidationStrategy } from '../types'

/** 校验请求超时时间，避免长时间挂起的请求拖慢编辑器。 */
const VALIDATION_TIMEOUT_MS = 8000

/** 单个策略的实现签名。 */
type ValidationHandler = (value: string, context: RemoteValidationContext) => Promise<RemoteValidationResult>

/** 策略可用的上下文信息。 */
export interface RemoteValidationContext {
  /** 节点 UUID，Docker 类校验需要。 */
  nodeUuid?: string
  /** 触发校验的递增序号，用于丢弃过期响应。 */
  requestId: number
}

/** 判断错误是否为 HTTP 状态码匹配。 */
function isHttpStatus(error: unknown, status: number): boolean {
  const response = (error as { response?: { status?: number } } | null)?.response
  return response?.status === status
}

/**
 * Shell 命令合法性校验，复用后端 `command-legal` 接口。
 *
 * 该接口对超级管理员直接放行；对普通用户会返回是否命中警告/禁用列表，
 * 命中禁用列表时以业务失败返回（HTTP 200 + code != 1），这里转成诊断。
 *
 * @param value 命令文本。
 * @returns 校验结果。
 */
async function validateShellCommand(value: string): Promise<RemoteValidationResult> {
  const command = String(value ?? '').trim()
  if (!command) return { diagnostics: [] }
  try {
    const response = await axios.post('/api/group-tasks/command-legal', { command }, { timeout: VALIDATION_TIMEOUT_MS })
    const body = (response as { data?: unknown }).data as
      | { code?: number; message?: unknown; data?: unknown }
      | undefined
    const diagnostics: EditorDiagnostic[] = []
    const message = readMessageText(body?.message)
    if (body?.code !== 1 && message) {
      diagnostics.push({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 1,
        endColumn: 1,
        message,
        severity: 'error',
      })
    } else if (message) {
      diagnostics.push({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 1,
        endColumn: 1,
        message,
        severity: 'warning',
      })
    }
    return { diagnostics }
  } catch (error) {
    return handleValidationError(error)
  }
}

/**
 * Docker daemon.json 校验，走节点 `docker:config:validate` 动作。
 *
 * @param value daemon.json 文本。
 * @param context 校验上下文，需要 nodeUuid。
 * @returns 校验结果。
 */
async function validateDockerDaemonConfig(
  value: string,
  context: RemoteValidationContext,
): Promise<RemoteValidationResult> {
  const text = String(value ?? '').trim()
  if (!text) return { diagnostics: [] }
  if (!context.nodeUuid) return { diagnostics: [] }
  try {
    const response = await axios.post(
      `/api/nodes/${context.nodeUuid}/docker/config/validate`,
      { daemon_json: text },
      { timeout: VALIDATION_TIMEOUT_MS },
    )
    const body = (response as { data?: unknown }).data as
      | { code?: number; message?: unknown; data?: unknown }
      | undefined
    if (body?.code === 1) return { diagnostics: [] }
    const message = readMessageText(body?.message)
    return {
      diagnostics: message
        ? [{
            startLineNumber: 1,
            startColumn: 1,
            endLineNumber: 1,
            endColumn: 1,
            message,
            severity: 'error',
          }]
        : [],
    }
  } catch (error) {
    return handleValidationError(error)
  }
}

/**
 * 统一处理校验请求异常。
 *
 * @param error 请求异常。
 * @returns 校验结果。
 */
function handleValidationError(error: unknown): RemoteValidationResult {
  if (isHttpStatus(error, 403) || isHttpStatus(error, 401)) {
    return { diagnostics: [] }
  }
  return { diagnostics: [], unavailableReason: 'validation-unavailable' }
}

/**
 * 读取后端统一响应里的 message 文案。
 *
 * @param message 原始 message 字段。
 * @returns 可展示的字符串，无法解析返回空串。
 */
function readMessageText(message: unknown): string {
  if (typeof message === 'string') return message
  if (message && typeof message === 'object') {
    const key = (message as { key?: unknown }).key
    if (typeof key === 'string') return key
  }
  return ''
}

/** 冻结的策略注册表。 */
const VALIDATION_HANDLERS: Readonly<Record<RemoteValidationStrategy, ValidationHandler>> = Object.freeze({
  'shell-command': (value) => validateShellCommand(value),
  'docker-daemon-config': (value, context) => validateDockerDaemonConfig(value, context),
})

/**
 * 判断策略名是否已注册。
 *
 * @param strategy 策略名。
 * @returns 已注册返回 true。
 */
export function isKnownValidationStrategy(strategy: string | null | undefined): strategy is RemoteValidationStrategy {
  if (!strategy) return false
  return Object.prototype.hasOwnProperty.call(VALIDATION_HANDLERS, strategy)
}

/**
 * 执行后端校验。
 *
 * @param strategy 策略名。
 * @param value 编辑器文本。
 * @param context 校验上下文。
 * @returns 校验结果；未知策略返回空诊断。
 */
export async function runRemoteValidation(
  strategy: string | null | undefined,
  value: string,
  context: RemoteValidationContext,
): Promise<RemoteValidationResult> {
  if (!isKnownValidationStrategy(strategy)) return { diagnostics: [] }
  return VALIDATION_HANDLERS[strategy](value, context)
}
