/**
 * usePanelRefresh — 节点工作台面板重新启用时的数据新鲜度控制。
 *
 * 工作台内所有面板都由 KeepAlive 缓存，切换面板只做启用/停用切换，
 * 因此组件不会重新挂载，`onMounted` 也不再触发。数据新鲜度改由本函数承担：
 * 重新启用时若距上次刷新已超过陈旧阈值就补一次刷新，并可暂停/恢复
 * 只在激活期间需要运行的心跳或订阅。
 *
 * 注意 Vue 的 `onActivated` 在首次挂载时同样会触发（首次挂载与重新启用
 * 走同一条激活路径），因此这里显式跳过第一次激活：首次挂载的数据由组件
 * 自身的 `onMounted` 负责，否则 `staleMs: 0` 的面板会在首次进入时重复请求。
 */
import { onActivated, onDeactivated } from 'vue'

/** 面板刷新策略。 */
export interface PanelRefreshOptions {
  /**
   * 距上次刷新超过该毫秒数才在重新启用时刷新，默认 30000。
   * 传 0 表示每次重新启用都刷新（此时 `markRefreshed` 不再有抑制效果）。
   */
  staleMs?: number
  /** 面板重新启用时立即调用，用于恢复心跳或订阅。 */
  resume?: () => void
  /** 面板被停用时调用，用于暂停心跳或订阅。 */
  pause?: () => void
}

/** 面板刷新控制器。 */
export interface PanelRefreshController {
  /** 标记刚刚完成一次刷新，避免紧接着的重新启用重复拉取。 */
  markRefreshed: () => void
}

const DEFAULT_STALE_MS = 30_000

/**
 * 注册面板的启用/停用数据刷新策略。
 *
 * @param refresh 需要按陈旧阈值补做的刷新动作。
 * @param options 陈旧阈值与启停回调。
 * @returns 供调用方主动打点的控制器。
 */
export function usePanelRefresh(
  refresh: () => void,
  options: PanelRefreshOptions = {},
): PanelRefreshController {
  const staleMs = options.staleMs ?? DEFAULT_STALE_MS
  let lastRefreshedAt = Date.now()
  let activatedOnce = false

  const markRefreshed = (): void => {
    lastRefreshedAt = Date.now()
  }

  onActivated(() => {
    if (!activatedOnce) {
      activatedOnce = true
      return
    }
    options.resume?.()
    if (Date.now() - lastRefreshedAt < staleMs) return
    markRefreshed()
    refresh()
  })

  onDeactivated(() => {
    options.pause?.()
  })

  return { markRefreshed }
}
