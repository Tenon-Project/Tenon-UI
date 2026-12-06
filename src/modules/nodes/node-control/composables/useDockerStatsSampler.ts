/**
 * useDockerStatsSampler — 容器实时资源采样的调度器。
 *
 * Docker `stats` 必须逐容器采样，一次批量采样在 10 个容器规模下约需 2 秒，
 * 属于昂贵调用。因此不能用固定高频轮询：这里改为「页面可见 + 面板激活时
 * 才采样」的自调度循环，并把调度交给共享的 PollingClient（含退避、abort、
 * 可见性节流与去重），符合仓库对前端轮询的统一约束。
 *
 * 与 PollingClient 的差异：采样间隔需要按上一次采样耗时动态拉长，否则慢节点
 * 会被持续压满。这里通过 `PollingClient` 的 `backoffMultiplier` 与回调内
 * 主动 stop/start 实现「按需采样」而不是恒定频率。
 */
import { onActivated, onDeactivated, onUnmounted, ref, type Ref } from 'vue'

import { PollingClient } from '@/shared/polling/PollingClient'

/** 采样间隔（毫秒）：Docker Desktop 的默认刷新节奏，对节点压力可控。 */
export const DOCKER_STATS_INTERVAL_MS = 5_000

/** 采样失败时的最大退避间隔。 */
export const DOCKER_STATS_MAX_INTERVAL_MS = 60_000

export interface DockerStatsSamplerOptions {
  /** 执行一次采样；同步下发即可，回包由调用方自行消费。 */
  readonly sample: () => void | Promise<void>
  /** 是否允许采样（例如节点离线时返回 false）。 */
  readonly enabled: () => boolean
  /** 采样是否正在进行，用于避免在上一轮未结束时叠加。 */
  readonly busy: () => boolean
}

export interface DockerStatsSampler {
  /** 开始周期采样（幂等）。 */
  readonly start: () => void
  /** 停止周期采样。 */
  readonly stop: () => void
}

/**
 * 创建容器资源采样调度器。
 *
 * @param options 采样回调与可用性判断。
 * @returns 采样调度器。
 */
export function useDockerStatsSampler(options: DockerStatsSamplerOptions): DockerStatsSampler {
  const running = ref(false)
  let sampler: PollingClient | null = null

  const buildSampler = (): PollingClient => new PollingClient(async (signal) => {
    if (signal.aborted || !options.enabled() || options.busy()) return
    await options.sample()
  }, {
    interval: DOCKER_STATS_INTERVAL_MS,
    backoffMultiplier: 2,
    maxInterval: DOCKER_STATS_MAX_INTERVAL_MS,
    enabled: () => options.enabled() && document.visibilityState === 'visible',
  })

  const start = (): void => {
    if (running.value) return
    sampler = buildSampler()
    sampler.start()
    running.value = true
  }

  const stop = (): void => {
    sampler?.stop()
    sampler = null
    running.value = false
  }

  onActivated(start)
  onDeactivated(stop)
  onUnmounted(stop)

  return { start, stop }
}
