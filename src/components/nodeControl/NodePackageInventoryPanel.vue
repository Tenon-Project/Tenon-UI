<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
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
const { t } = useI18n()

const snapshot = ref<NodePackageInventorySnapshot | null>(null)
const loading = shallowRef(false)
const collecting = shallowRef(false)
const history = ref<NodePackageInventoryHistoryItem[]>([])
const selectedSnapshotId = shallowRef('')
const searchKeyword = shallowRef('')
const sourceFilter = shallowRef('all')
const changesPanel = ref<string[]>([])
const page = shallowRef(1)
const pageSize = 50

const currentSnapshotId = computed(() => (
  history.value.find((item) => item.is_current)?.snapshot_id || history.value[0]?.snapshot_id || ''
))
const viewingHistorical = computed(() => (
  Boolean(selectedSnapshotId.value && currentSnapshotId.value && selectedSnapshotId.value !== currentSnapshotId.value)
))
const historySelectOptions = computed(() => history.value.map((item) => ({
  title: t('node.control.packageInventory.historyOption', {
    collectedAt: displayBrowserDateTime(item.collected_at, item.collected_at || '--'),
    currentSuffix: item.is_current ? t('node.control.packageInventory.latestSuffix') : '',
    packages: item.package_count,
    changes: item.change_count,
  }),
  value: item.snapshot_id,
})))

const formattedCollectedAt = computed(() => (
  snapshot.value?.collected_at
    ? displayBrowserDateTime(snapshot.value.collected_at, snapshot.value.collected_at)
    : ''
))

const sourceFilterOptions = computed(() => {
  const uniqueSources = [...new Set((snapshot.value?.packages || []).map((item) => String(item.source || '')).filter(Boolean))].sort()
  return [
    { title: t('node.control.packageInventory.allSources'), value: 'all' },
    ...uniqueSources.map((src) => ({ title: src, value: src })),
  ]
})

const filteredPackages = computed(() => {
  const list = snapshot.value?.packages || []
  const kw = searchKeyword.value.trim().toLowerCase()
  const src = sourceFilter.value
  return list.filter((item) => {
    if (src !== 'all' && String(item.source || '') !== src) return false
    if (!kw) return true
    return String(item.name || '').toLowerCase().includes(kw)
      || String(item.version || '').toLowerCase().includes(kw)
      || String(item.source || '').toLowerCase().includes(kw)
  })
})
const pageCount = computed(() => Math.max(1, Math.ceil(filteredPackages.value.length / pageSize)))
const visiblePackages = computed(() => {
  const current = Math.min(page.value, pageCount.value)
  const start = (current - 1) * pageSize
  return filteredPackages.value.slice(start, start + pageSize)
})
const maintenanceRelatedChanges = computed(() => history.value.reduce((total, item) => total + item.maintenance_related_changes, 0))
const visibleChanges = computed(() => (snapshot.value?.changes || []).slice(0, 30))
const hiddenChangeCount = computed(() => Math.max(0, (snapshot.value?.changes?.length || 0) - visibleChanges.value.length))

function changeLabel(change: NodePackageChange) {
  if (change.kind === 'added') return t('node.control.packageInventory.changeKinds.added')
  if (change.kind === 'removed') return t('node.control.packageInventory.changeKinds.removed')
  return t('node.control.packageInventory.changeKinds.changed')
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
    selectedSnapshotId.value = snapshot.value?.snapshot_id || currentSnapshotId.value
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.packageInventory.messages.loadFailed'))
  } finally {
    loading.value = false
  }
}

async function viewHistory(snapshotId: string) {
  if (!props.nodeUuid || !snapshotId) return
  if (snapshotId === currentSnapshotId.value) {
    await refresh()
    return
  }
  loading.value = true
  try {
    selectedSnapshotId.value = snapshotId
    snapshot.value = dataOf<NodePackageInventorySnapshot>(await getNodePackageInventoryHistorySnapshotApi(props.nodeUuid, snapshotId))
    page.value = 1
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.packageInventory.messages.historyLoadFailed'))
  } finally {
    loading.value = false
  }
}

function handleSnapshotSelect(value: string) {
  if (!value) return
  void viewHistory(value)
}

async function collect() {
  if (!props.nodeUuid || !props.online) return
  collecting.value = true
  try {
    await collectNodePackageInventoryApi(props.nodeUuid, crypto.randomUUID())
    message.showSuccess(null, t('node.control.packageInventory.messages.collectDispatched'))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.packageInventory.messages.collectFailed'))
  } finally {
    collecting.value = false
  }
}

onMounted(refresh)
defineExpose({ refresh, viewHistory })
</script>

<template>
  <v-card class="node-package-inventory" variant="tonal">
    <v-card-title class="text-subtitle-1 d-flex align-center justify-space-between flex-wrap ga-2">
      <span>{{ $t('node.control.packageInventory.title') }}</span>
      <div class="d-flex align-center flex-wrap ga-2">
        <v-select
          v-if="historySelectOptions.length > 1"
          v-model="selectedSnapshotId"
          data-testid="package-history-select"
          :items="historySelectOptions"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.packageInventory.historyLabel')"
          style="min-width: 240px; max-width: 340px"
          @update:model-value="handleSnapshotSelect"
        />
        <v-btn v-permission="'node.inventory.collect'" data-testid="package-inventory-collect" size="small" color="primary" :disabled="!online" :loading="collecting" @click="collect">{{ $t('node.control.packageInventory.actions.collect') }}</v-btn>
        <v-btn size="small" variant="tonal" :loading="loading" @click="refresh">{{ $t('node.control.packageInventory.actions.refresh') }}</v-btn>
      </div>
    </v-card-title>
    <v-card-text class="node-package-inventory__body">
      <v-alert
        v-if="viewingHistorical"
        data-testid="package-historical-banner"
        type="warning"
        variant="tonal"
        density="compact"
      >
        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <span>{{ $t('node.control.packageInventory.historicalBanner', { snapshot: formattedCollectedAt || selectedSnapshotId }) }}</span>
          <v-btn size="x-small" color="warning" variant="flat" @click="refresh">{{ $t('node.control.packageInventory.actions.returnToLatest') }}</v-btn>
        </div>
      </v-alert>

      <v-alert v-if="!online" density="compact" type="warning" variant="tonal">{{ $t('node.control.packageInventory.messages.offline') }}</v-alert>
      <div v-else-if="snapshot?.status === 'none'" class="node-package-inventory__empty" data-testid="package-inventory-empty-state">
        <StateIllustration name="no-inventory" :width="96" class="mx-0" />
        <span>{{ $t('node.control.packageInventory.messages.empty') }}</span>
      </div>
      <template v-else>
        <div class="d-flex flex-wrap ga-3 node-package-inventory__meta">
          <span>
            {{ snapshot?.platform }} / {{ snapshot?.package_manager }}
            <span v-if="formattedCollectedAt">{{ $t('node.control.packageInventory.meta.collectedAt', { time: formattedCollectedAt }) }}</span>
            <span v-if="snapshot?.reboot_required">{{ $t('node.control.packageInventory.meta.rebootRequired') }}</span>
          </span>
          <span v-if="history.length">{{ $t('node.control.packageInventory.meta.historySummary', { count: history.length, maintenanceChanges: maintenanceRelatedChanges }) }}</span>
        </div>

        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <div class="d-flex align-center flex-wrap ga-2">
            <v-text-field
              v-model="searchKeyword"
              density="compact"
              variant="outlined"
              hide-details
              clearable
              prepend-inner-icon="mdi-magnify"
              :placeholder="$t('node.control.packageInventory.searchPlaceholder')"
              style="min-width: 240px; max-width: 320px"
              @update:model-value="page = 1"
            />
            <v-select
              v-model="sourceFilter"
              data-testid="package-source-filter"
              :items="sourceFilterOptions"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.packageInventory.sourceFilterLabel')"
              style="min-width: 150px; max-width: 200px"
              @update:model-value="page = 1"
            />
          </div>
          <span class="node-package-inventory__meta">
            {{ $t('node.control.packageInventory.packageCount', { filtered: filteredPackages.length, total: snapshot?.packages?.length || 0 }) }}
          </span>
        </div>

        <v-table v-if="visiblePackages.length" density="compact" class="node-package-inventory__table border rounded">
          <thead><tr><th>{{ $t('node.control.packageInventory.columns.name') }}</th><th>{{ $t('node.control.packageInventory.columns.version') }}</th><th>{{ $t('node.control.packageInventory.columns.source') }}</th></tr></thead>
          <tbody>
            <tr v-for="item in visiblePackages" :key="`${item.source}:${item.name}:${item.version}`">
              <td>{{ item.name }}</td><td><code>{{ item.version }}</code></td><td>{{ item.source }}</td>
            </tr>
          </tbody>
        </v-table>
        <div v-if="pageCount > 1" class="d-flex justify-end">
          <v-pagination v-model="page" :length="pageCount" density="compact" total-visible="5" />
        </div>

        <!-- Collapsible Diff Changes Section -->
        <v-expansion-panels v-if="visibleChanges.length" v-model="changesPanel" variant="accordion" flat class="border rounded">
          <v-expansion-panel value="changes">
            <v-expansion-panel-title class="text-caption py-2">
              <div class="d-flex align-center ga-2">
                <span>{{ $t('node.control.packageInventory.changes.title', { count: snapshot?.changes?.length || visibleChanges.length }) }}</span>
                <v-chip v-if="maintenanceRelatedChanges" color="success" size="x-small" variant="tonal">
                  {{ $t('node.control.packageInventory.changes.maintenanceRelatedCount', { count: maintenanceRelatedChanges }) }}
                </v-chip>
              </div>
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <v-list density="compact" class="node-package-inventory__changes">
                <v-list-item v-for="change in visibleChanges" :key="`${change.source}:${change.package_name}`" :title="changeDetail(change)" :subtitle="`${change.source} · ${changeLabel(change)}`">
                  <template #append><v-chip v-if="change.maintenance_context?.maintenance_window_id" color="success" size="x-small" variant="tonal">{{ $t('node.control.packageInventory.changes.maintenanceRelated') }}</v-chip></template>
                </v-list-item>
              </v-list>
              <div v-if="hiddenChangeCount" class="node-package-inventory__meta pt-1">{{ $t('node.control.packageInventory.changes.truncatedHint', { limit: 30 }) }}</div>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
      </template>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-package-inventory__body { display: grid; gap: 12px; }
.node-package-inventory__meta { color: rgba(var(--v-theme-on-surface), .62); font-size: 12px; }
.node-package-inventory__table { max-height: 360px; overflow: auto; }
.node-package-inventory__changes { padding: 0; }
.node-package-inventory__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px 16px;
  border-radius: 8px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 13px;
}
</style>
