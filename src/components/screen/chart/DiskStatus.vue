<template>
  <v-table
    v-if="data.length > 0"
    style="width: 100%;"
    class="screen-table"
    density="compact"
    theme="dark"
  >
    <thead>
    <tr>
      <th class="table-header">{{ $t('screen.charts.fields.node') }}</th>
      <th class="table-header">{{ $t('screen.charts.fields.total') }}</th>
      <th class="table-header">{{ $t('screen.charts.fields.used') }}</th>
      <th class="table-header">{{ $t('screen.charts.fields.available') }}</th>
    </tr>
    </thead>
    <tbody>
    <tr v-for="item in props.data" :key="item.name" class="table-row">
      <td>{{ item.name }}</td>
      <td>{{ format.formatBytes(item.data.total) }}</td>
      <td>{{ Math.ceil((item.data.used * 100)) + '%' }}</td>
      <td>{{ Math.ceil((item.data.free * 100)) + '%' }}</td>
    </tr>
    </tbody>
  </v-table>
  <ScreenEmptyState v-else icon="mdi-harddisk-remove" :title="$t('screen.charts.empty.noDiskData')"/>
</template>

<script setup lang="ts">
import ScreenEmptyState from "@/components/screen/ScreenEmptyState.vue";
import format from "../../../scripts/utils/format";

interface DiskStatusItem {
  name: string
  data: {
    total: number
    used: number
    free: number
  }
}

const props = withDefaults(defineProps<{
  data?: DiskStatusItem[]
}>(), {
  data: () => [],
})
</script>

<style scoped>
.screen-table {
  background: transparent !important;
}

.screen-table :deep(thead) {
  background: rgba(0, 229, 255, 0.08) !important;
}

.screen-table :deep(th) {
  color: rgba(255, 255, 255, 0.9) !important;
  font-weight: 600 !important;
  border-bottom: 1px solid rgba(0, 229, 255, 0.15) !important;
}

.screen-table :deep(td) {
  color: rgba(255, 255, 255, 0.75) !important;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04) !important;
}

.screen-table :deep(.table-row:hover) {
  background: rgba(0, 229, 255, 0.05) !important;
}
</style>
