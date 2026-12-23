<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import CpuWatch from '@/components/charts/node/watch/cpuWatch.vue'
import disk_io_watch from '@/components/charts/node/watch/diskIO_Watch.vue'
import MemoryWatch from '@/components/charts/node/watch/memoryWatch.vue'
import Network_watch from '@/components/charts/node/watch/networkWatch.vue'
import AcceleratorWatch from '@/components/charts/node/watch/acceleratorWatch.vue'
import { getNodePerformanceRecordsApi } from '@/shared/api/node_manager'
import type { PerformanceRecordData, UsageEntry } from '@/types/api'

/** 实时监控首次进入时预加载的近期历史窗口（15 分钟）。 */
const PRELOAD_WINDOW_MS = 15 * 60_000

const props = defineProps<{
  node_uuid?: string
  status_data: any
  base_info: any
}>()

const resolvedNodeUuid = computed(() => String(props.node_uuid || props.base_info?.node_uuid || '').trim())
const historyEntries = ref<UsageEntry[]>([])
let preloadAbortController: AbortController | null = null

function abortPreload(): void {
  if (preloadAbortController) {
    preloadAbortController.abort()
    preloadAbortController = null
  }
}

async function preloadRecentHistory(nodeUuid: string): Promise<void> {
  abortPreload()
  historyEntries.value = []
  if (!nodeUuid) return
  const controller = new AbortController()
  preloadAbortController = controller
  const end = new Date()
  const start = new Date(end.getTime() - PRELOAD_WINDOW_MS)
  try {
    const res = await getNodePerformanceRecordsApi(
      nodeUuid,
      {
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        device: '_all',
      },
      controller.signal,
    )
    if (controller.signal.aborted || nodeUuid !== resolvedNodeUuid.value) return
    const payload = res?.data as unknown as PerformanceRecordData | undefined
    historyEntries.value = Array.isArray(payload?.usage_data) ? payload.usage_data : []
  } catch {
    // 历史接口失败或被取消时静默回退为纯实时采样，不打断监控面板展示。
    if (!controller.signal.aborted && nodeUuid === resolvedNodeUuid.value) {
      historyEntries.value = []
    }
  } finally {
    if (preloadAbortController === controller) {
      preloadAbortController = null
    }
  }
}

watch(
  resolvedNodeUuid,
  (nodeUuid) => {
    void preloadRecentHistory(nodeUuid)
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  abortPreload()
})

const hasAccelerators = computed(() => (
  (Array.isArray(props.status_data?.accelerators) && props.status_data.accelerators.length > 0)
  || historyEntries.value.some((entry) => Array.isArray(entry.accelerator_usage) && entry.accelerator_usage.length > 0)
))
const tab = ref<string | null>('cpu')
</script>

<template>
  <v-tabs
    v-model="tab"
    class="watch-tabs"
    color="primary"
    density="compact"
  >
    <v-tab
      prepend-icon="mdi-cpu-64-bit"
      text="CPU"
      value="cpu"
    ></v-tab>
    <v-tab
      prepend-icon="mdi-memory"
      :text="$t('node.control.watch.memory')"
      value="memory"
    ></v-tab>
    <v-tab
      prepend-icon="mdi-harddisk"
      :text="$t('node.control.watch.diskIo')"
      value="disk_io"
    ></v-tab>
    <v-tab
      prepend-icon="mdi-network-outline"
      :text="$t('node.control.watch.network')"
      value="network"
    ></v-tab>
    <v-tab
      v-if="hasAccelerators"
      prepend-icon="mdi-expansion-card"
      :text="$t('node.control.watch.accelerator')"
      value="accelerator"
    ></v-tab>
  </v-tabs>
  <v-sheet class="watch-stage" :height="300" width="100%">
    <v-window v-model="tab" v-if="base_info?.node_online" :key="resolvedNodeUuid">
      <v-window-item value="cpu">
        <cpu-watch
          :cpu_core_number="base_info?.node_system_info?.core_count"
          :cpu_usage="status_data?.cpu_usage"
          :cpu_core_usage_data="status_data?.cpu_core"
          :update_time="status_data?.timestamp"
          :history="historyEntries"
        />
      </v-window-item>
      <v-window-item value="memory">
        <memory-watch
          :update_time="status_data?.timestamp"
          :max="base_info?.node_system_info?.memory_total"
          :usage="status_data?.memory"
          :history="historyEntries"
        />
      </v-window-item>
      <v-window-item value="disk_io">
        <disk_io_watch
          :usage_data="status_data?.disk_io"
          :update_time="status_data?.timestamp"
          :history="historyEntries"
        />
      </v-window-item>
      <v-window-item value="network">
        <network_watch
          :update_time="status_data?.timestamp"
          :usage_data="status_data?.network_io"
          :history="historyEntries"
        />
      </v-window-item>
      <v-window-item v-if="hasAccelerators" value="accelerator">
        <accelerator-watch
          :update_time="status_data?.timestamp"
          :usage_data="status_data?.accelerators || []"
          :history="historyEntries"
        />
      </v-window-item>
    </v-window>
  </v-sheet>
</template>

<style scoped>
.watch-tabs {
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.watch-tabs :deep(.v-tab) {
  min-width: max-content;
  height: 36px;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0;
  text-transform: none;
}

.watch-stage {
  position: relative;
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.12);
}
.v-window, .v-window .v-window-item {
  width: 100%;
  height: 100%;
}
</style>
