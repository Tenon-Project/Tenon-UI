/**
 * useDockerSession — 节点 Docker 请求的生命周期管理。
 *
 * 面板与节点之间是「下发 request_id → 等 `docker:*:result` 回包」的异步模型，
 * 没有请求-响应关联的框架支持。这里把请求登记、回包匹配、超时回收收敛到
 * 一处，并对外暴露逐请求的 loading 标记，界面才能只对真正在等回包的操作置灰，
 * 而不是整页打转。
 *
 * 超时回收是必需的：节点在请求执行中掉线时不会有回包，没有超时就会永久
 * 占住 loading 与背压槽位。
 */
import { computed, onUnmounted, ref, type ComputedRef, type Ref } from 'vue'

/** 单次 Docker 请求的追踪记录。 */
export interface DockerPendingRequest {
  readonly resource: string
  readonly operation: string
  /** 操作对象摘要，用于在提示里指明是哪个对象。 */
  readonly target: string
  /** 回包后是否自动刷新当前列表。 */
  readonly refresh: boolean
}

/** 请求超时（毫秒）。节点侧的 stats 批量采样约 2 秒，预留长操作余量。 */
export const DOCKER_REQUEST_TIMEOUT_MS = 60_000

export interface DockerSessionOptions {
  /** 下发动作；返回 false 表示通道不可用（离线）。 */
  readonly send: (payload: Record<string, unknown>) => boolean
  /** 超时或被拒绝时的失效回调。 */
  readonly onExpired?: (requestId: string, request: DockerPendingRequest) => void
}

export interface DockerSession {
  /** 未回包请求表，键为 request_id。 */
  readonly pending: Ref<Record<string, DockerPendingRequest>>
  /** 是否有任何未回包请求。 */
  readonly busy: ComputedRef<boolean>
  /** 指定资源是否有未回包请求。 */
  readonly busyFor: (resource: string, operation?: string) => boolean
  /** 下发一次 Docker 请求，返回 request_id；通道不可用时返回 null。 */
  readonly request: (
    resource: string,
    operation: string,
    data?: Record<string, unknown>,
    options?: { readonly refresh?: boolean; readonly target?: string },
  ) => string | null
  /** 由回包处理方调用，结束一个请求。 */
  readonly settle: (requestId: string) => DockerPendingRequest | undefined
  /** 清空全部追踪（节点重新上线等场景）。 */
  readonly clear: () => void
}

/** 生成请求 ID，优先用 crypto.randomUUID。 */
function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

/**
 * 创建 Docker 请求会话。
 *
 * @param options 下发通道与失效回调。
 * @returns 请求会话控制器。
 */
export function useDockerSession(options: DockerSessionOptions): DockerSession {
  const pending = ref<Record<string, DockerPendingRequest>>({})
  const timers = new Map<string, ReturnType<typeof setTimeout>>()

  const clearTimer = (requestId: string): void => {
    const timer = timers.get(requestId)
    if (timer) {
      clearTimeout(timer)
      timers.delete(requestId)
    }
  }

  const settle = (requestId: string): DockerPendingRequest | undefined => {
    clearTimer(requestId)
    const request = pending.value[requestId]
    if (!request) return undefined
    const next = { ...pending.value }
    delete next[requestId]
    pending.value = next
    return request
  }

  const request: DockerSession['request'] = (resource, operation, data = {}, requestOptions = {}) => {
    const requestId = createRequestId()
    const record: DockerPendingRequest = {
      resource,
      operation,
      target: requestOptions.target ?? '',
      refresh: requestOptions.refresh ?? true,
    }
    pending.value = { ...pending.value, [requestId]: record }
    timers.set(requestId, setTimeout(() => {
      timers.delete(requestId)
      const expired = pending.value[requestId]
      if (!expired) return
      settle(requestId)
      options.onExpired?.(requestId, expired)
    }, DOCKER_REQUEST_TIMEOUT_MS))
    const accepted = options.send({ ...data, resource, operation, request_id: requestId })
    if (!accepted) {
      settle(requestId)
      return null
    }
    return requestId
  }

  const busy = computed(() => Object.keys(pending.value).length > 0)

  const busyFor = (resource: string, operation?: string): boolean => (
    Object.values(pending.value).some((item) => (
      item.resource === resource && (operation === undefined || item.operation === operation)
    ))
  )

  const clear = (): void => {
    for (const requestId of [...timers.keys()]) clearTimer(requestId)
    pending.value = {}
  }

  onUnmounted(clear)

  return { pending, busy, busyFor, request, settle, clear }
}
