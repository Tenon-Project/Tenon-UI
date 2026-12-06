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
      <th class="table-header">IP</th>
      <th class="table-header">{{ $t('screen.charts.fields.receiveMb') }}</th>
      <th class="table-header">{{ $t('screen.charts.fields.sendMb') }}</th>
    </tr>
    </thead>
    <tbody>
    <tr v-for="item in props.data" :key="item.name" class="table-row">
      <td>{{ item.name }}</td>
      <td>{{ item.data.ip }}</td>
      <td>{{ byteToMegabyteConversion(item.data.recv) }}</td>
      <td>{{ byteToMegabyteConversion(item.data.send) }}</td>
    </tr>
    </tbody>
  </v-table>
  <ScreenEmptyState v-else icon="mdi-lan-disconnect" :title="$t('screen.charts.empty.noNetworkData')"/>
</template>

<script setup lang="ts">
import ScreenEmptyState from "@/components/screen/ScreenEmptyState.vue";

interface NetworkItem {
  name: string
  data: {
    ip: string
    recv: number
    send: number
  }
}

const props = defineProps<{
  data: NetworkItem[]
}>()

const byteToMegabyteConversion = (byte: number) => {
  return (byte / 1024 / 1024).toFixed(2)
}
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
