<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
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
const search = ref<string>("")
let poller: PollingClient | null = null
let initialFetch: AbortController | null = null
let latestRequestId = 0

const headers = [
  { key: "pid", title: "PID" },
  { key: "name", title: t('node.control.process.fields.name') },
  { key: "status", title: t('node.control.process.fields.status') },
  { key: "username", title: t('node.control.process.fields.user') },
  { key: "cpu_percent", title: t('node.control.process.fields.cpu'), stock: false },
  { key: "memory_usage", title: t('node.control.process.fields.memory'), stock: false },
  { title: t('node.control.process.fields.actions'), key: 'actions', sortable: false },
]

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
  } finally {
    if (requestId === latestRequestId) loading.value = false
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
  if (!panelActive) return
  activateProcessStream()
})
</script>

<template>
  <v-sheet :min-height="300" width="100%">
    <node-offline-overlay :flag="!online"/>
    <div class="table" v-if="online">
      <v-text-field
        v-model="search"
        :label="$t('node.control.process.search')"
        prepend-inner-icon="mdi-magnify"
        variant="outlined"
        hide-details
        single-line
      ></v-text-field>

      <v-data-table-virtual
        :headers="headers"
        :items="process_list"
        :search="search"
        :loading="process_list.length < 1 && online"
        :loading-text="$t('node.control.process.loading')"
        height="clamp(20rem, 62vh, 46rem)"
      >
        <template v-slot:loading>
          <v-skeleton-loader type="table-row@10"></v-skeleton-loader>
        </template>

        <template v-slot:item.status="{ value }">
          <v-chip :color="get_status_color(value)">
            {{ value }}
          </v-chip>
        </template>

        <template v-slot:item.actions="{ item }">
          <div class="action-btn">
            <v-btn size="small" color="warning" variant="text" @click="kill(item)">{{ $t('node.control.process.kill') }}</v-btn>
            <v-btn size="small" color="red" variant="text" @click="kill(item, true)">{{ $t('node.control.process.killTree') }}</v-btn>
          </div>

        </template>
      </v-data-table-virtual>
    </div>
  </v-sheet>
</template>

<style scoped>

</style>
