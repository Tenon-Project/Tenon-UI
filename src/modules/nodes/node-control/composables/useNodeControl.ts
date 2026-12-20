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

/**
 * 用量快照的顶层字段（网关与 REST overview 同源，见 gateway telemetry ingest）。
 * 实时帧按「至少携带一个已知字段」校验，拒绝无关事件载荷写入状态页。
 */
const USAGE_SNAPSHOT_FIELDS: ReadonlySet<string> = new Set([
  'accelerators',
  'cpu_core',
  'cpu_usage',
  'disk_io',
  'disk_space',
  'loadavg',
  'memory',
  'memory_used',
  'network_io',
  'swap',
  'timestamp',
])

/**
 * 从实时帧提取合法的用量快照。
 *
 * 网关把每个遥测样本的完整快照经 `node:update_usage_data` 推给浏览器；
 * 帧数据形状非法（缺失所有已知数据字段）时返回 null，调用方保留旧值。
 * `timestamp` 只用于排序与去重，不构成快照存在的证据：仅含 timestamp 的帧
 * 会被误判为「未采集到任何读数」并清空既有读数。
 */
function extractUsageSnapshot(data: unknown): Record<string, unknown> | null {
  if (!isRecord(data)) return null
  for (const key of Object.keys(data)) {
    if (key !== 'timestamp' && USAGE_SNAPSHOT_FIELDS.has(key)) return data
  }
  return null
}

/**
 * 解析快照时间戳为毫秒数。
 *
 * 网关按 RFC3339Nano 写 `timestamp`（小数秒精度可变，同秒下 `Z` 与 `.123Z`
 * 的字典序与时间序相反），必须经 Date.parse 比较；解析失败返回 null，
 * 调用方回退原有覆盖语义。
 */
function snapshotEpochMs(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * 延迟到达的 REST 快照可能比刚到的实时帧更旧：仅当其时间戳不早于当前
 * 实时值时才接受覆盖，避免把展示短暂打回旧值（最迟一个推送周期自愈）。
 * 任一侧时间戳不可比较时保持原有覆盖语义。
 */
function snapshotNotOlderThan(incoming: Record<string, unknown>, current: unknown): boolean {
  if (!isRecord(current)) return true
  const next = snapshotEpochMs(incoming.timestamp)
  const prev = snapshotEpochMs(current.timestamp)
  if (next === null || prev === null) return true
  return next >= prev
}

function extractOnlineState(data: unknown, fallback: boolean): boolean {
  if (isRecord(data)) {
    const payload = data as NodeControlStatusPayload
    if (typeof payload.node_online === 'boolean') return payload.node_online
  }
  return fallback
}

/** 两次概览补读之间的最小间隔：节点刚上线时推送帧很密，一帧一读没有意义。 */
export const OVERVIEW_REFRESH_MIN_INTERVAL_MS = 1500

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
  let overviewRefreshInFlight = false
  let lastOverviewRefreshAt: number | null = null

  const resetNodeState = () => {
    baseInfo.value = null
    usageData.value = null
    online.value = false
    systemOperationEvent.value = null
    systemManagementEvent.value = null
    overviewRefreshInFlight = false
    lastOverviewRefreshAt = null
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
      // 快照缺失（节点尚无遥测）时保留已有实时值，不用空快照覆盖；
      // 延迟到达的旧快照同样不得回退较新的实时读数（见 snapshotNotOlderThan）。
      if (payload?.usage && isRecord(payload.usage) && snapshotNotOlderThan(payload.usage, usageData.value)) {
        usageData.value = payload.usage
      }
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

    unsub.push(client.subscribe('overview:refresh', (data) => {
      const payload = isRecord(data) ? (data as unknown as NodeControlInitPayload) : null
      // 上下线以实时事件为准：补读只负责补齐节点信息与用量，不用快照里的在线标记覆盖事件结论。
      if (payload?.base_info) {
        baseInfo.value = {
          ...payload.base_info,
          node_online: online.value,
        }
      }
      // 补读发起后实时帧可能已更新用量：只在补读带回非空快照且时间戳不早于
      // 当前实时值时覆盖，避免延迟的旧快照把读数短暂打回旧值。
      if (payload?.usage && isRecord(payload.usage) && snapshotNotOlderThan(payload.usage, usageData.value)) {
        usageData.value = payload.usage
      }
    }))

    /** 节点上线时页面手里的概览还没有它的基础信息或最新用量：补读一次把状态页填满。 */
    const refreshOverviewIfIncomplete = () => {
      if (!online.value) return
      if (baseInfo.value?.node_system_info && usageData.value !== null) return
      const now = Date.now()
      const tooSoon = lastOverviewRefreshAt !== null && now - lastOverviewRefreshAt < OVERVIEW_REFRESH_MIN_INTERVAL_MS
      if (overviewRefreshInFlight || tooSoon) return
      lastOverviewRefreshAt = now
      overviewRefreshInFlight = true
      void client.refreshOverview().finally(() => {
        overviewRefreshInFlight = false
      })
    }

    const applyOnlineState = (data: unknown, fallback: boolean) => {
      const nextOnline = extractOnlineState(data, fallback)
      const cameOnline = nextOnline && !online.value
      online.value = nextOnline
      if (baseInfo.value) {
        baseInfo.value = {
          ...baseInfo.value,
          node_online: nextOnline,
        }
      }
      if (cameOnline) refreshOverviewIfIncomplete()
    }

    unsub.push(client.subscribe('node:online', (data) => { applyOnlineState(data, true) }))
    unsub.push(client.subscribe('node:offline', (data) => { applyOnlineState(data, false) }))
    // 网关每 5 秒推送的完整用量快照（与 REST overview 同源）：直接应用，让状态页
    // 跟随节点遥测实时刷新；此前只把它当补读触发器，状态卡会冻结在页面加载时的值。
    unsub.push(client.subscribe('node:update_usage_data', (data) => {
      const snapshot = extractUsageSnapshot(data)
      if (snapshot) usageData.value = snapshot
      refreshOverviewIfIncomplete()
    }))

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
