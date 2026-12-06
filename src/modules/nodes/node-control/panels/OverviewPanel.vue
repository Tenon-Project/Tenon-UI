<script setup lang="ts">
import { computed } from 'vue'

defineOptions({ name: 'OverviewPanel' })

import DiskPartitionList from '@/components/nodeControl/diskPartitionList.vue'
import NodeInfo from '@/components/nodeControl/nodeInfo.vue'
import NodeStatus from '@/components/nodeControl/nodeStatus.vue'
import NodeSystemOperations from '@/components/nodeControl/nodeSystemOperations.vue'
import NodeWatch from '@/components/nodeControl/nodeWatch.vue'
import type { NodeControlBaseInfo } from '../protocol'

const props = withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  usageData?: unknown
  online?: boolean
  systemOperationEvent?: Record<string, unknown> | null
}>(), {
  baseInfo: null,
  online: false,
})

const usage = computed<Record<string, unknown>>(() => (
  props.usageData && typeof props.usageData === 'object' && !Array.isArray(props.usageData)
    ? props.usageData as Record<string, unknown>
    : {}
))
const partitions = computed(() => Array.isArray(usage.value.disk_space) ? usage.value.disk_space : [])
</script>

<template>
  <div class="overview-panel">
    <div v-if="baseInfo" class="overview-panel__grid">
      <section v-if="online" class="overview-panel__card overview-panel__card--wide">
        <h3>{{ $t('node.control.cards.systemStatus') }}</h3>
        <node-status :status_data="usage" :base_info="baseInfo" />
      </section>
      <section v-if="online" class="overview-panel__card overview-panel__card--wide">
        <h3>{{ $t('node.control.cards.monitor') }}</h3>
        <node-watch :status_data="usage" :base_info="baseInfo" />
      </section>
      <section class="overview-panel__card" :class="{ 'overview-panel__card--wide': !online }">
        <h3>{{ $t('node.control.cards.nodeInfo') }}</h3>
        <node-info :node_base_info="baseInfo" />
      </section>
      <section v-if="online" class="overview-panel__card">
        <h3>{{ $t('node.control.cards.diskList') }}</h3>
        <disk-partition-list :partition_list="partitions" />
      </section>
      <!--
        重启与关机是破坏性操作，单独成卡与只读信息区分，
        避免被读成节点信息的一部分。
      -->
      <section v-if="online" class="overview-panel__card overview-panel__card--wide">
        <h3>{{ $t('node.control.systemOperations.title') }}</h3>
        <node-system-operations
          :node-uuid="baseInfo.node_uuid"
          :node-name="baseInfo.node_name"
          :online="online"
          :operation-event="systemOperationEvent"
        />
      </section>
    </div>
  </div>
</template>

<style scoped>
.overview-panel,
.overview-panel__grid {
  display: grid;
  gap: 16px;
}

.overview-panel__grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.overview-panel__card {
  min-width: 0;
  padding: 16px;
  border: 0;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.overview-panel__card--wide {
  grid-column: 1 / -1;
}

.overview-panel__card h3 {
  margin: 0 0 14px;
  font-size: 14px;
  font-weight: 700;
}

@media (max-width: 900px) {
  .overview-panel__grid {
    grid-template-columns: 1fr;
  }

  .overview-panel__card--wide {
    grid-column: auto;
  }
}
</style>
