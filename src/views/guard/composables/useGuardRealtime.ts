import { onBeforeUnmount, onMounted } from 'vue'
import { createWebSocket, getWebSocketBaseUrl, type RealtimeClient } from '@/shared/realtime/client'

/**
 * 订阅 Guard 用户实时通道。
 *
 * 同一用户的角标与审批中心共享 `/ws/guard/user/` 下行频道；状态变化
 * 以 300ms 合并刷新，避免批量投票时触发请求风暴。
 */
export function useGuardRealtime(onChange: () => void, isEnabled: () => boolean = () => true) {
  let socket: RealtimeClient | null = null
  let generation = 0
  let refreshTimer: number | undefined

  function scheduleRefresh(): void {
    if (refreshTimer !== undefined) return
    refreshTimer = window.setTimeout(() => {
      refreshTimer = undefined
      onChange()
    }, 300)
  }

  async function connect(): Promise<void> {
    if (!isEnabled() || socket) return
    const attempt = ++generation
    try {
      const client = await createWebSocket(`${getWebSocketBaseUrl()}/ws/guard/user/`, {
        autoReconnect: true,
        onmessage: (event) => {
          try {
            const message = JSON.parse(String(event.data)) as { action?: string }
            if (message.action === 'guard.changed') scheduleRefresh()
          } catch {
            // Guard 通道只下发结构化状态变化；非 JSON 帧忽略。
          }
        },
      })
      if (attempt !== generation) {
        client.close()
        return
      }
      socket = client
    } catch {
      // 实时通道不可用时保留手动刷新。
    }
  }

  function suspend() {
    generation++
    if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
    refreshTimer = undefined
    socket?.close()
    socket = null
  }

  function restore(event: PageTransitionEvent) {
    if (!event.persisted || !isEnabled()) return
    void connect()
    scheduleRefresh()
  }

  onMounted(() => {
    window.addEventListener('pagehide', suspend)
    window.addEventListener('pageshow', restore)
    void connect()
  })

  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', suspend)
    window.removeEventListener('pageshow', restore)
    suspend()
  })

  return { scheduleRefresh }
}
