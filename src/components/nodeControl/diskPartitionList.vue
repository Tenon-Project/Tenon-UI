<script setup lang="ts">
// @ts-nocheck
import { computed } from 'vue'
import format from "@/scripts/utils/format"
import calculate from "@/scripts/utils/calculate"

const props = withDefaults(defineProps<{ partition_list?: any[] }>(), { partition_list: () => [] })

/** 使用率直接从 props 派生：之前用 watch 填充本地表，首次挂载不触发，
 *  导致进度条恒为 0% 而文字显示真实值。 */
const partitions = computed(() => (Array.isArray(props.partition_list) ? props.partition_list : []))

function usage_of(partition: any): number {
  return calculate.calculate_percentage(partition.used, partition.total, 1) || 0
}

function usage_color(usage: number): string {
  if (usage < 30) return 'green'
  else if (usage > 30 && usage < 70) return "secondary"
  else if (usage > 70) return 'red'
  return 'grey'
}
</script>

<template>
  <v-list v-if="partitions.length" class="disk-list">
    <v-list-item
      v-for="partition in partitions"
      :key="`${partition.device}-${partition.mount_point}`"
      class="disk-list__item"
    >
      <v-progress-linear
        :model-value="usage_of(partition)"
        :color="usage_color(usage_of(partition))"
        height="25"
      >
        <template v-slot:default>
          <strong>{{ usage_of(partition) }}%</strong>
        </template>
      </v-progress-linear>
      <div class="disk-list__meta">
        <span v-if="partition.device !== partition.mount_point">{{ $t('node.control.disk.device') }}：{{ partition.device }}</span>
        <span>{{ $t('node.control.disk.mountPoint') }}：{{ partition.mount_point }}</span>
        <span>{{ $t('node.control.disk.fileSystem') }}：{{ partition.fs_type }}</span>
        <span>{{ $t('node.control.disk.total') }}：{{ format.formatBytes(partition.total) }}</span>
        <span>{{ $t('node.control.disk.available') }}：{{ format.formatBytes(partition.total - partition.used) }}</span>
      </div>
    </v-list-item>
  </v-list>
</template>

<style scoped>
.disk-list {
  overflow: hidden;
  max-height: 300px;
  padding: 0;
  background: transparent;
}
.disk-list:hover {
  overflow-y: auto;
}

.disk-list__item {
  padding: 9px 0 !important;
}

.disk-list__item:not(:last-child) {
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.disk-list__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 8px;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 12px;
  line-height: 1.4;
}

.disk-list__meta span {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
