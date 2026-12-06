/**
 * useNodeControl — 节点控制工作台的连接与共享状态。
 *
 * 只维护整页共享的状态：连接快照、节点基础信息、实时用量、在线状态，
 * 以及系统操作/系统管理任务状态推送。各面板自身需要的进程列表、性能记录、
 * 终端输出由面板直接订阅自己的 action，避免同一条消息被重复处理。
 */
import { ref, onMounted, onUnmounted, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { NodeControlClient } from '../api/NodeControlClient'
import type { NodeControlConnectionStatus } from '../api/NodeControlClient'
import type {
  NodeControlBaseInfo,
  NodeControlInitPayload,
  NodeControlStatusPayload,
} from '../protocol'

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function extractOnlineState(data: unknown, fallback: boolean): boolean {
  if (isRecord(data)) {
    const payload = data as NodeControlStatusPayload
    if (typeof payload.node_online === 'boolean') return payload.node_online
  }
  return fallback
}

export function useNodeControl(nodeUuid: MaybeRefOrGetter<string>) {
  const client = new NodeControlClient()
  const baseInfo = ref<NodeControlBaseInfo | null>(null)
  const usageData = ref<unknown>(null)
  const online = ref(false)
  const connected = ref(false)
  const connectionStatus = ref<NodeControlConnectionStatus>('idle')
  const connectionError = ref<string | null>(null)
  const reconnectAttempt = ref(0)
  const systemOperationEvent = ref<Record<string, unknown> | null>(null)
  const systemManagementEvent = ref<Record<string, unknown> | null>(null)

  let unsub: (() => void)[] = []
  let stopNodeWatch: (() => void) | null = null

  const resetNodeState = () => {
    baseInfo.value = null
    usageData.value = null
    online.value = false
    systemOperationEvent.value = null
    systemManagementEvent.value = null
  }

  onMounted(() => {
    unsub.push(client.subscribeConnection((snapshot) => {
      connectionStatus.value = snapshot.status
      connectionError.value = snapshot.error
      reconnectAttempt.value = snapshot.reconnectAttempt
      connected.value = snapshot.status === 'connected'
    }))

    unsub.push(client.subscribe('init', (data) => {
      const payload = isRecord(data) ? (data as unknown as NodeControlInitPayload) : null
      baseInfo.value = payload?.base_info ?? null
      usageData.value = payload?.usage ?? null
      online.value = payload?.base_info?.node_online ?? false
      // init 是节点侧确认连接可用的第一条业务消息：只在仍处于握手阶段时
      // 补正连接状态，避免 transport 已就绪但快照停在 connecting。已经进入
      // error 的连接不能被这条消息翻回健康态，否则迟到的 init 会清掉真实故障。
      if (connectionStatus.value !== 'error') {
        connected.value = true
        if (connectionStatus.value === 'connecting') {
          connectionStatus.value = 'connected'
          connectionError.value = null
          reconnectAttempt.value = 0
        }
      }
    }))

    const applyOnlineState = (data: unknown, fallback: boolean) => {
      const nextOnline = extractOnlineState(data, fallback)
      online.value = nextOnline
      if (baseInfo.value) {
        baseInfo.value = {
          ...baseInfo.value,
          node_online: nextOnline,
        }
      }
    }

    unsub.push(client.subscribe('node:online', (data) => { applyOnlineState(data, true) }))
    unsub.push(client.subscribe('node:offline', (data) => { applyOnlineState(data, false) }))

    unsub.push(client.subscribe('node:system_operation_status', (data) => {
      systemOperationEvent.value = isRecord(data) ? data : null
    }))
    unsub.push(client.subscribe('node:system_management_status', (data) => {
      systemManagementEvent.value = isRecord(data) ? data : null
    }))

    const initialNodeUuid = toValue(nodeUuid).trim()
    if (initialNodeUuid) void client.connect(initialNodeUuid)
    stopNodeWatch = watch(
      () => toValue(nodeUuid),
      (nextNodeUuid, previousNodeUuid) => {
        const normalizedNodeUuid = nextNodeUuid.trim()
        if (normalizedNodeUuid === previousNodeUuid.trim()) return
        resetNodeState()
        if (!normalizedNodeUuid) {
          client.disconnect()
          return
        }
        void client.connect(normalizedNodeUuid)
      },
    )
  })

  onUnmounted(() => {
    stopNodeWatch?.()
    stopNodeWatch = null
    unsub.forEach(fn => fn())
    client.disconnect()
  })

  return {
    client,
    baseInfo,
    online,
    connected,
    connectionStatus,
    connectionError,
    reconnectAttempt,
    systemOperationEvent,
    systemManagementEvent,
    usageData,
  }
}
