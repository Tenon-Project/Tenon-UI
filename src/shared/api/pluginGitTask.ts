import { getPluginGitTaskApi } from './plugins'
import type { PluginActionResponse } from './pluginActionResponse'
import { PollingClient } from '@/shared/polling'

/** 任务终态标记：与后端 `data.status` 契约一致。 */
export const PLUGIN_GIT_TASK_RUNNING = 'running'

// 后端任务缓存 TTL 为 15 分钟、git clone 自身允许 120s，前端等待窗口需覆盖
// 完整安装过程，避免后台仍在执行时前端已判超时。
const DEFAULT_TASK_TIMEOUT_MS = 600_000

/**
 * 等待插件 Git 安装/升级/更新检查后台任务到达终态。
 *
 * 安装与升级接口只提交任务，`git clone` 在后台线程执行；本函数通过共享
 * `PollingClient` 轮询（带退避、可见性节流与请求中止），任务结束后返回
 * 终态响应信封，由调用方复用现有的 sandbox / 权限 / 协议 / 依赖处理逻辑。
 *
 * @param taskId 后台任务 ID。
 * @param timeoutMs 最长等待时间，超时后返回超时错误信封。
 * @returns 终态响应信封。
 */
export function awaitPluginGitTask(
  taskId: string,
  timeoutMs: number = DEFAULT_TASK_TIMEOUT_MS,
): Promise<PluginActionResponse> {
  return new Promise<PluginActionResponse>((resolve) => {
    const startedAt = Date.now()
    let settled = false

    const finish = (payload: PluginActionResponse) => {
      if (settled) return
      settled = true
      poller.stop()
      resolve(payload)
    }

    const poller = new PollingClient(async () => {
      if (Date.now() - startedAt > timeoutMs) {
        finish({
          status: 0,
          code: 'PLUGIN_GIT_TASK_TIMEOUT',
          message: '插件任务仍在后台执行，请稍后刷新插件列表查看结果',
          data: { task_id: taskId },
        })
        return
      }
      try {
        const res = await getPluginGitTaskApi(taskId)
        const payload = res as unknown as PluginActionResponse
        if (payload?.data?.status === PLUGIN_GIT_TASK_RUNNING && !payload.code) return
        finish(payload)
      } catch (error) {
        // 网络类失败交给 PollingClient 退避重试；任务不存在等确定性错误直接结束。
        const payload = (error as { response?: { data?: PluginActionResponse } })?.response?.data
        if (payload?.code) finish(payload)
      }
    }, { interval: 1000, backoffMultiplier: 1.6, maxInterval: 5000 })

    poller.start()
  })
}
