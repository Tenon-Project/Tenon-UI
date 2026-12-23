<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import format from '@/scripts/utils/format'
import NodeOfflineOverlay from "@/components/nodeControl/nodeOfflineOverlay.vue"
import dialogs from "@/scripts/utils/dialogs"
import message from "@/scripts/utils/message"
import { getApiMessage } from "@/scripts/utils/apiMessage"
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import { PollingClient } from '@/shared/polling/PollingClient'
import { getNodeProcessesApi, killNodeProcessApi } from '@/shared/api/node_manager'
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'

const { t } = useI18n()

const props = defineProps<{
  client?: NodeControlPort
  node_uuid?: string
  online: boolean
}>()

const PROCESS_POLL_INTERVAL_MS = 5_000
const PROCESS_POLL_MAX_INTERVAL_MS = 30_000

/** 进程列表行数据。 */
interface NodeProcessRow {
  pid: number
  name: string
  status: string
  username: string
  cpu_percent: number
  memory_usage: number
  swap_usage: number
}

const process_list = ref<NodeProcessRow[]>([])
const loading = ref(false)
/** 首帧是否已完成（成功或失败）。骨架屏只应在「还没拿到首帧」时显示，
 *  否则「加载成功但列表为空」会被误判为加载中而永远转圈。 */
const initialLoaded = ref(false)
/** 最近一次拉取失败的本地化错误文案；成功时清空。 */
const fetchError = ref<string | null>(null)
const search = ref<string>("")
let poller: PollingClient | null = null
let initialFetch: AbortController | null = null
let latestRequestId = 0

const headers = computed(() => [
  { key: "pid", title: "PID", width: 84, minWidth: 76 },
  { key: "name", title: t('node.control.process.fields.name'), width: 240, minWidth: 200 },
  { key: "status", title: t('node.control.process.fields.status'), width: 108, minWidth: 96 },
  { key: "username", title: t('node.control.process.fields.user'), width: 120, minWidth: 100 },
  { key: "cpu_percent", title: t('node.control.process.fields.cpu'), width: 108, minWidth: 96, align: 'end' as const },
  { key: "memory_usage", title: t('node.control.process.fields.memory'), width: 120, minWidth: 108, align: 'end' as const },
  { title: t('node.control.process.fields.actions'), key: 'actions', sortable: false, width: 196, minWidth: 188, align: 'end' as const },
])

function formatMemoryValue(val: unknown): string {
  const num = Number(val)
  if (!Number.isFinite(num) || num < 0) return '--'
  return format.formatBytes(num)
}

function applyProcessList(data: unknown) {
  const candidate = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { process_list?: unknown }).process_list)
      ? (data as { process_list: unknown[] }).process_list
      : null
  if (candidate) {
    process_list.value = candidate as NodeProcessRow[]
  }
}

async function fetchProcessList(signal?: AbortSignal, options: { fresh?: boolean } = {}) {
  if (!props.node_uuid || !props.online) return
  const requestId = ++latestRequestId
  const requestNodeUuid = props.node_uuid
  loading.value = true
  try {
    const params = options.fresh ? { fresh: true } : {}
    const res = await getNodeProcessesApi(props.node_uuid, params, signal)
    // 杀进程后的 fresh 刷新可能与更早的周期轮询乱序返回，丢弃过期响应。
    if (requestId !== latestRequestId || requestNodeUuid !== props.node_uuid) return
    applyProcessList(res?.data)
    fetchError.value = null
  } catch (err: unknown) {
    // 过期响应或主动 abort 不算失败：不覆盖错误态，也不误清空数据。
    if (requestId !== latestRequestId || requestNodeUuid !== props.node_uuid) return
    if (signal?.aborted) return
    // 403（节点侧未开启该功能）等错误已由全局层 toast 提示，
    // 这里仅记录文案供表格上方一次性展示，不重复弹层。
    const errData = (err as { response?: { data?: unknown } })?.response?.data
    fetchError.value = getApiMessage(
      (errData && typeof errData === 'object' ? errData : { message: err instanceof Error ? err.message : '' }) as Record<string, unknown>,
      t('node.control.process.loadFailed'),
    )
  } finally {
    if (requestId === latestRequestId) {
      loading.value = false
      initialLoaded.value = true
    }
  }
}

function kill(process_info: NodeProcessRow, tree = false) {
  dialogs.confirm(
    t('node.control.process.confirmTitle', { process: process_info.name, pid: process_info.pid }),
    t('node.control.process.confirmText'), "warning"
  ).then(async (value: boolean) => {
    if (!value || !props.node_uuid) return
    try {
      const res = await killNodeProcessApi(props.node_uuid, {
        pid: Number(process_info.pid),
        tree_mode: tree,
      })
      if (res?.data?.ok === false) {
        message.showError(null, getApiMessage(res.data, 'common.messages.operationFailed'))
        return
      }
      await fetchProcessList(undefined, { fresh: true })
    } catch (err: unknown) {
      const errData = (err as { response?: { data?: Record<string, unknown> } })?.response?.data
      message.showError(null, getApiMessage(errData || { message: err instanceof Error ? err.message : '' }, 'common.messages.operationFailed'))
    }
  })
}

function get_status_color(status: string): string {
  switch (status) {
    case 'running': return 'green'
    case 'warning': return 'yellow'
    case 'sleeping': return 'grey'
    case 'disk-sleep':
    case 'disk sleep':
    case 'idle':
    case 'waking':
    case 'zombie':
    case 'parked':
      return 'grey'
    case 'stopped': return 'red'
    default: return ''
  }
}

function stopPolling() {
  poller?.stop()
  poller = null
  initialFetch?.abort()
  initialFetch = null
}

function streamCanStayActive() {
  return Boolean(props.node_uuid) && props.online && (typeof document === 'undefined' || document.visibilityState !== 'hidden')
}

function activateProcessStream() {
  if (!streamCanStayActive()) return
  stopPolling()
  // PollingClient 的首个定时窗口是完整间隔：先立即拉一帧，避免面板
  // 挂载后空等 5 秒才出现进程数据。
  initialFetch = new AbortController()
  void fetchProcessList(initialFetch.signal).catch(() => undefined)
  poller = new PollingClient(async (signal) => {
    if (signal.aborted || !streamCanStayActive()) return
    await fetchProcessList(signal)
  }, {
    interval: PROCESS_POLL_INTERVAL_MS,
    backoffMultiplier: 2,
    maxInterval: PROCESS_POLL_MAX_INTERVAL_MS,
    enabled: streamCanStayActive,
  })
  poller.start()
}

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') {
    stopPolling()
    return
  }
  // 面板被 KeepAlive 缓存时，切到别的功能后浏览器仍会派发可见性变化：
  // 此时不该为一个不可见的面板重新拉取进程列表。
  if (!panelActive) return
  activateProcessStream()
}

/** 面板当前是否处于激活（可见）状态；停用后忽略可见性恢复事件。 */
let panelActive = true

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  activateProcessStream()
})

// 面板被 KeepAlive 缓存：停用时停止共享轮询并标记为非激活，重新启用时重新拉取并恢复。
usePanelRefresh(activateProcessStream, {
  staleMs: 0,
  resume: () => { panelActive = true },
  pause: () => {
    panelActive = false
    stopPolling()
  },
})

onUnmounted(() => {
  stopPolling()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})

watch(() => [props.online, props.node_uuid], ([val]) => {
  if (!val) {
    stopPolling()
    return
  }
  // 换节点或重新上线：上一节点的首帧/错误态不再适用，回到「加载中」语义。
  if (!panelActive) return
  initialLoaded.value = false
  fetchError.value = null
  process_list.value = []
  activateProcessStream()
})
</script>

<template>
  <v-sheet :min-height="300" width="100%">
    <node-offline-overlay :flag="!online"/>
    <div class="table" v-if="online">
      <div class="process-toolbar mb-2">
        <v-text-field
          v-model="search"
          :label="$t('node.control.process.search')"
          prepend-inner-icon="mdi-magnify"
          density="compact"
          variant="outlined"
          hide-details
          single-line
          clearable
          class="flex-grow-1"
        />
        <v-chip size="small" variant="tonal" color="primary" class="process-numeric">{{ process_list.length }}</v-chip>
      </div>

      <!-- 拉取失败（如节点侧未开启该功能）时一次性提示，不重复弹层；
           骨架屏只覆盖「尚未拿到首帧」的阶段，避免空列表永久 loading。 -->
      <v-alert
        v-if="initialLoaded && fetchError"
        type="error"
        density="compact"
        variant="tonal"
        class="mt-2"
      >
        {{ fetchError }}
      </v-alert>

      <div class="process-table-shell">
        <v-data-table-virtual
          :headers="headers"
          :items="process_list"
          :search="search"
          :loading="loading && !initialLoaded"
          :no-data-text="$t('node.control.process.empty')"
          :loading-text="$t('node.control.process.loading')"
          height="clamp(20rem, 62vh, 46rem)"
          class="process-table"
        >
          <template v-slot:loading>
            <v-skeleton-loader type="table-row@10"></v-skeleton-loader>
          </template>

          <template v-slot:item.pid="{ value }">
            <span class="process-numeric text-body-2">{{ value }}</span>
          </template>

          <template v-slot:item.name="{ item }">
            <span class="process-name" :title="item.name">{{ item.name }}</span>
          </template>

          <template v-slot:item.status="{ value }">
            <v-chip size="x-small" variant="tonal" :color="get_status_color(value)">
              {{ value }}
            </v-chip>
          </template>

          <template v-slot:item.username="{ value }">
            <span class="process-user" :title="String(value ?? '')">{{ value }}</span>
          </template>

          <template v-slot:item.cpu_percent="{ value }">
            <span class="process-numeric text-body-2">{{ typeof value === 'number' ? `${value.toFixed(1)}%` : value }}</span>
          </template>

          <template v-slot:item.memory_usage="{ value }">
            <span class="process-numeric text-body-2">{{ formatMemoryValue(value) }}</span>
          </template>

          <template v-slot:item.actions="{ item }">
            <div class="process-actions">
              <v-btn size="small" color="warning" variant="text" @click="kill(item)">{{ $t('node.control.process.kill') }}</v-btn>
              <v-btn size="small" color="red" variant="text" @click="kill(item, true)">{{ $t('node.control.process.killTree') }}</v-btn>
            </div>
          </template>
        </v-data-table-virtual>
      </div>
    </div>
  </v-sheet>
</template>

<style scoped>
.process-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.process-table-shell {
  width: 100%;
  overflow-x: auto;
}

.process-table :deep(.v-table__wrapper) {
  overflow-x: auto;
}

.process-table :deep(table) {
  min-width: 920px;
}

.process-table :deep(th),
.process-table :deep(td) {
  white-space: nowrap;
}

.process-name {
  display: block;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.process-user {
  display: block;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.process-numeric {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.process-actions {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  flex-wrap: nowrap;
  white-space: nowrap;
}
</style>
