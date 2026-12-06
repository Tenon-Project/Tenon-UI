<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import message from '@/scripts/utils/message'
import {
  collectNodePackageInventoryApi,
  getNodePackageInventoryApi,
  getNodePackageInventoryHistorySnapshotApi,
  listNodePackageInventoryHistoryApi,
  type NodePackageChange,
  type NodePackageInventoryHistoryItem,
  type NodePackageInventorySnapshot,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string; online: boolean }>()

const snapshot = ref<NodePackageInventorySnapshot | null>(null)
const loading = shallowRef(false)
const collecting = shallowRef(false)
const history = ref<NodePackageInventoryHistoryItem[]>([])
const visiblePackages = computed(() => (snapshot.value?.packages || []).slice(0, 100))
const hiddenPackageCount = computed(() => Math.max(0, (snapshot.value?.packages?.length || 0) - visiblePackages.value.length))
const historicalItems = computed(() => history.value.filter(item => !item.is_current))
const maintenanceRelatedChanges = computed(() => history.value.reduce((total, item) => total + item.maintenance_related_changes, 0))
const visibleChanges = computed(() => (snapshot.value?.changes || []).slice(0, 30))
const hiddenChangeCount = computed(() => Math.max(0, (snapshot.value?.changes?.length || 0) - visibleChanges.value.length))

function changeLabel(change: NodePackageChange) {
  if (change.kind === 'added') return '新增'
  if (change.kind === 'removed') return '移除'
  return '版本变化'
}

function changeDetail(change: NodePackageChange) {
  if (change.kind === 'added') return `${change.package_name} ${change.after_version}`
  if (change.kind === 'removed') return `${change.package_name} ${change.before_version}`
  return `${change.package_name} ${change.before_version} -> ${change.after_version}`
}

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data
    ? (data as { data?: T }).data || null
    : data as T || null
}

async function refresh() {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    const [snapshotResponse, historyResponse] = await Promise.all([
      getNodePackageInventoryApi(props.nodeUuid),
      listNodePackageInventoryHistoryApi(props.nodeUuid),
    ])
    snapshot.value = dataOf<NodePackageInventorySnapshot>(snapshotResponse)
    history.value = dataOf<{ items?: NodePackageInventoryHistoryItem[] }>(historyResponse)?.items || []
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取节点软件包清单')
  } finally {
    loading.value = false
  }
}

async function viewHistory(snapshotId: string) {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    snapshot.value = dataOf<NodePackageInventorySnapshot>(await getNodePackageInventoryHistorySnapshotApi(props.nodeUuid, snapshotId))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取历史软件包快照')
  } finally {
    loading.value = false
  }
}

async function collect() {
  if (!props.nodeUuid || !props.online) return
  collecting.value = true
  try {
    await collectNodePackageInventoryApi(props.nodeUuid, crypto.randomUUID())
    message.showSuccess(null, '软件包清单采集已下发')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '软件包清单采集提交失败')
  } finally {
    collecting.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <v-card class="node-package-inventory" variant="tonal">
    <v-card-title class="text-subtitle-1">软件包清单</v-card-title>
    <v-card-text class="node-package-inventory__body">
      <div class="node-package-inventory__actions">
        <v-btn v-permission="'node.inventory.collect'" data-testid="package-inventory-collect" color="primary" :disabled="!online" :loading="collecting" @click="collect">采集软件包</v-btn>
        <v-btn variant="tonal" :loading="loading" @click="refresh">刷新</v-btn>
      </div>
      <v-alert v-if="!online" density="compact" type="warning" variant="tonal">节点离线，不能采集软件包清单。</v-alert>
      <v-alert v-else-if="snapshot?.status === 'none'" density="compact" type="info" variant="tonal">尚无软件包清单。</v-alert>
      <template v-else>
        <div class="node-package-inventory__meta">
          {{ snapshot?.platform }} / {{ snapshot?.package_manager }}
          <span v-if="snapshot?.collected_at">，采集时间：{{ snapshot.collected_at }}</span>
          <span v-if="snapshot?.reboot_required">，节点报告需要重启</span>
        </div>
        <div v-if="history.length" class="node-package-inventory__meta">历史快照：{{ history.length }}；维护关联差异：{{ maintenanceRelatedChanges }}</div>
        <v-list v-if="historicalItems.length" density="compact">
          <v-list-item v-for="item in historicalItems" :key="item.snapshot_id" :title="item.collected_at" :subtitle="`${item.package_count} 个软件包，${item.change_count} 项变化`">
            <template #append><v-btn size="small" variant="text" @click="viewHistory(item.snapshot_id)">查看快照</v-btn></template>
          </v-list-item>
        </v-list>
        <v-table v-if="visiblePackages.length" density="compact" class="node-package-inventory__table">
          <thead><tr><th>软件包</th><th>版本</th><th>来源</th></tr></thead>
          <tbody>
            <tr v-for="item in visiblePackages" :key="`${item.source}:${item.name}:${item.version}`">
              <td>{{ item.name }}</td><td>{{ item.version }}</td><td>{{ item.source }}</td>
            </tr>
          </tbody>
        </v-table>
        <div v-if="hiddenPackageCount" class="node-package-inventory__meta">当前视图仅显示前 100 项，其余 {{ hiddenPackageCount }} 项已保留在快照中。</div>
        <v-list v-if="visibleChanges.length" density="compact" class="node-package-inventory__changes">
          <v-list-item v-for="change in visibleChanges" :key="`${change.source}:${change.package_name}`" :title="changeDetail(change)" :subtitle="`${change.source} · ${changeLabel(change)}`">
            <template #append><v-chip v-if="change.maintenance_context?.maintenance_window_id" color="success" size="small">维护关联</v-chip></template>
          </v-list-item>
        </v-list>
        <div v-if="hiddenChangeCount" class="node-package-inventory__meta">仅显示前 30 项软件包差异。</div>
      </template>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-package-inventory__body { display: grid; gap: 12px; }
.node-package-inventory__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.node-package-inventory__meta { color: rgba(var(--v-theme-on-surface), .62); font-size: 12px; }
.node-package-inventory__table { max-height: 360px; overflow: auto; }
.node-package-inventory__changes { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }
</style>
