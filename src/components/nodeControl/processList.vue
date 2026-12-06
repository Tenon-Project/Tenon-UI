<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import NodeOfflineOverlay from "@/components/nodeControl/nodeOfflineOverlay.vue"
import dialogs from "@/scripts/utils/dialogs"
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'
import type { NodeControlProcessListPayload } from '@/modules/nodes/node-control/protocol'

const { t } = useI18n()

const props = defineProps<{
  client: NodeControlPort
  online: boolean
}>()

const PROCESS_STREAM_LIVENESS_INTERVAL_MS = 4_000
const livenessTimer = ref<ReturnType<typeof setTimeout> | null>(null)
const process_list = ref<any[]>([])
const search = ref<string>("")

const headers = [
  { key: "pid", title: "PID" },
  { key: "name", title: t('node.control.process.fields.name') },
  { key: "status", title: t('node.control.process.fields.status') },
  { key: "username", title: t('node.control.process.fields.user') },
  { key: "cpu_percent", title: t('node.control.process.fields.cpu'), stock: false },
  { key: "memory_usage", title: t('node.control.process.fields.memory'), stock: false },
  { title: t('node.control.process.fields.actions'), key: 'actions', sortable: false },
]

function applyProcessList(data: NodeControlProcessListPayload | unknown[]) {
  process_list.value = Array.isArray(data) ? data : data.process_list
}

function refreshStreamLiveness() { send("process_list:heartbeat", {}) }

function kill(process_info: any, tree = false) {
  dialogs.confirm(
    t('node.control.process.confirmTitle', { process: process_info.name, pid: process_info.pid }),
    t('node.control.process.confirmText'), "warning"
  ).then((value: boolean) => {
    if (value) send('process_list:kill', { pid: process_info.pid, tree })
  })
}

function send(action: string, data: unknown = {}) { return props.client.send(action, data) }

function get_status_color(status: string): string {
  switch (status) {
    case 'running': return 'green'
    case 'warning': return 'yellow'
    case 'sleeping': return 'grey'
    case 'disk sleep': return 'grey'
    case 'zombie': return 'grey'
    case 'stopped': return 'red'
    default: return ''
  }
}

let unsubscribeProcessList: (() => void) | null = null

function stopHeartbeat() {
  if (!livenessTimer.value) return
  clearTimeout(livenessTimer.value)
  livenessTimer.value = null
}

function streamCanStayActive() {
  return props.online && (typeof document === 'undefined' || document.visibilityState !== 'hidden')
}

function scheduleHeartbeat() {
  stopHeartbeat()
  if (!streamCanStayActive()) return
  livenessTimer.value = setTimeout(() => {
    livenessTimer.value = null
    if (!streamCanStayActive()) return
    refreshStreamLiveness()
    scheduleHeartbeat()
  }, PROCESS_STREAM_LIVENESS_INTERVAL_MS)
}

function activateProcessStream() {
  if (!streamCanStayActive()) return
  send('process_list:load', {})
  scheduleHeartbeat()
}

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') {
    stopHeartbeat()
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
  unsubscribeProcessList = props.client.subscribe('process_list:show', applyProcessList)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  activateProcessStream()
})

// 面板被 KeepAlive 缓存：停用时停止心跳并标记为非激活，重新启用时
// 重新拉取并恢复心跳。进程列表没有可用的陈旧数据，停用期间节点侧
// 也不再推送，故每次启用都重取。
usePanelRefresh(activateProcessStream, {
  staleMs: 0,
  resume: () => { panelActive = true },
  pause: () => {
    panelActive = false
    stopHeartbeat()
  },
})

onUnmounted(() => {
  stopHeartbeat()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  unsubscribeProcessList?.()
  unsubscribeProcessList = null
})

watch(() => props.online, (val) => {
  // 离线必须无条件停心跳（心跳对不可见面板也毫无意义）；
  // 上线则只在面板可见时恢复进程流，隐藏面板等下次激活由
  // usePanelRefresh 统一补拉，避免为一个看不见的面板拉流。
  if (!val) {
    stopHeartbeat()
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

      <v-data-table
        :headers="headers"
        :items="process_list"
        :search="search"
        :loading="process_list.length < 1 && online"
        :loading-text="$t('node.control.process.loading')"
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
      </v-data-table>
    </div>
  </v-sheet>
</template>

<style scoped>

</style>
