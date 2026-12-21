<script setup lang="ts">
import { computed, ref } from 'vue'
import CpuWatch from "@/components/charts/node/watch/cpuWatch.vue"
import disk_io_watch from "@/components/charts/node/watch/diskIO_Watch.vue"
import MemoryWatch from "@/components/charts/node/watch/memoryWatch.vue"
import Network_watch from "@/components/charts/node/watch/networkWatch.vue"
import AcceleratorWatch from "@/components/charts/node/watch/acceleratorWatch.vue"

const props = defineProps<{
  status_data: any
  base_info: any
}>()

const hasAccelerators = computed(() => Array.isArray(props.status_data?.accelerators) && props.status_data.accelerators.length > 0)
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
    <v-window v-model="tab" v-if="base_info.node_online">
      <v-window-item value="cpu">
        <cpu-watch
          :cpu_core_number="base_info?.node_system_info?.core_count"
          :cpu_usage="status_data.cpu_usage"
          :cpu_core_usage_data="status_data.cpu_core"
          :update_time="status_data.timestamp"
        />
      </v-window-item>
      <v-window-item value="memory">
        <memory-watch
          :update_time="status_data.timestamp"
          :max="base_info.node_system_info.memory_total"
          :usage="status_data.memory"
        />
      </v-window-item>
      <v-window-item value="disk_io">
        <disk_io_watch
          :usage_data="status_data.disk_io"
          :update_time="status_data.timestamp"
        />
      </v-window-item>
      <v-window-item value="network">
        <network_watch
          :update_time="status_data.timestamp"
          :usage_data="status_data.network_io"
        />
      </v-window-item>
      <v-window-item v-if="hasAccelerators" value="accelerator">
        <accelerator-watch
          :update_time="status_data.timestamp"
          :usage_data="status_data.accelerators || []"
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
