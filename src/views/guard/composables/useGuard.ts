import { ref } from 'vue'
import {
  guardConfirm,
  guardPreflight,
  type GuardPreflightResult,
  type GuardReceipt,
  type GuardScope,
} from '@/shared/api/guard'

export interface GuardRunOptions {
  kind: string
  payload: Record<string, unknown>
  scope?: GuardScope | null
  reason?: string
  /** 预检放行或确认完成后，携带回执调用业务接口。 */
  submit: (receipt: GuardReceipt) => Promise<unknown>
  /** 预检判定需要团队审批时，调用业务自己的异步提交接口。 */
  submitPending?: () => Promise<unknown>
}

export type GuardRunResult =
  | { state: 'done'; value: unknown }
  | { state: 'pending_approval'; value?: unknown }
  | { state: 'cancelled' }
  | { state: 'denied'; message: string }

/**
 * Guard 业务接入 composable。
 *
 * `run` 是宿主默认的完整流程：预检 → 放行直接提交；需要确认时打开
 * `GuardConfirmDialog`（宿主页面绑定 `confirmOpen` / `confirmPreflight`，
 * 确认后调用 `completeConfirm`）；需要团队审批时优先调用业务异步提交。
 * 不把交互策略硬编码进业务页面，也不直接请求 `/api/guard/submit`。
 */
export function useGuard() {
  const busy = ref(false)
  const confirmOpen = ref(false)
  const confirmPreflight = ref<GuardPreflightResult | null>(null)
  let pendingResolve: ((receipt: GuardReceipt | null) => void) | null = null

  function settleConfirm(receipt: GuardReceipt | null): void {
    const resolve = pendingResolve
    pendingResolve = null
    confirmOpen.value = false
    confirmPreflight.value = null
    resolve?.(receipt)
  }

  function completeConfirm(receipt: GuardReceipt): void {
    settleConfirm(receipt)
  }

  function cancelConfirm(): void {
    settleConfirm(null)
  }

  async function preflight(kind: string, payload: Record<string, unknown>, scope?: GuardScope | null) {
    return guardPreflight({ kind_id: kind, payload, scope })
  }

  async function confirm(
    challengeId: string,
    options: { phrase?: string; stepUpCode?: string; stepUpMethod?: string; trustSeconds?: number },
  ): Promise<GuardReceipt> {
    return guardConfirm(challengeId, {
      phrase: options.phrase,
      step_up_code: options.stepUpCode,
      step_up_method: options.stepUpMethod,
      trust_seconds: options.trustSeconds,
    })
  }

  async function run(options: GuardRunOptions): Promise<GuardRunResult> {
    busy.value = true
    try {
      const result = await guardPreflight({
        kind_id: options.kind,
        payload: options.payload,
        scope: options.scope,
        reason: options.reason,
      })
      if (result.outcome === 'pass') {
        if (!result.receipt) throw new Error('Guard 未返回放行回执')
        return { state: 'done', value: await options.submit(result.receipt) }
      }
      if (result.outcome === 'confirm') {
        confirmPreflight.value = result
        confirmOpen.value = true
        const receipt = await new Promise<GuardReceipt | null>((resolve) => {
          pendingResolve = resolve
        })
        if (!receipt) return { state: 'cancelled' }
        return { state: 'done', value: await options.submit(receipt) }
      }
      if (result.outcome === 'approval') {
        const value = options.submitPending
          ? await options.submitPending()
          : undefined
        return { state: 'pending_approval', value }
      }
      return {
        state: 'denied',
        message: 'Guard 拒绝了该操作',
      }
    } finally {
      busy.value = false
    }
  }

  return {
    busy,
    confirmOpen,
    confirmPreflight,
    preflight,
    confirm,
    run,
    completeConfirm,
    cancelConfirm,
  }
}
