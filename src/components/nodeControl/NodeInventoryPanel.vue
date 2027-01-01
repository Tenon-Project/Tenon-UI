<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import message from '@/scripts/utils/message'
import {
  collectNodeInventoryApi,
  getNodeInventoryApi,
  getNodeInventoryHistorySnapshotApi,
  listNodeInventoryHistoryApi,
  type NodeInventoryHistoryItem,
  type NodeInventorySnapshot,
} from '@/shared/api/node_manager'
import { acceleratorBackendLabel, acceleratorLabel, acceleratorVendorSummary } from '@/shared/utils/acceleratorDisplay'
import NodeGpuHealthPanel from './NodeGpuHealthPanel.vue'

const props = defineProps<{ nodeUuid: string; online: boolean }>()
const { t } = useI18n()

const snapshot = ref<NodeInventorySnapshot | null>(null)
const loading = shallowRef(false)
const collecting = shallowRef(false)
const history = ref<NodeInventoryHistoryItem[]>([])
const selectedSnapshotId = shallowRef<string>('')
const gpuHealthRef = ref<{ refresh?: () => Promise<void> | void } | null>(null)

const currentSnapshotId = computed(() => (
  history.value.find((item) => item.is_current)?.snapshot_id || history.value[0]?.snapshot_id || ''
))
const viewingHistorical = computed(() => (
  Boolean(selectedSnapshotId.value && currentSnapshotId.value && selectedSnapshotId.value !== currentSnapshotId.value)
))
const historySelectOptions = computed(() => history.value.map((item) => ({
  title: t('node.control.inventory.historyOption', {
    collectedAt: displayBrowserDateTime(item.collected_at, item.collected_at || '--'),
    currentSuffix: item.is_current ? t('node.control.inventory.latestSuffix') : '',
    count: item.change_count,
  }),
  value: item.snapshot_id,
})))

const formattedCollectedAt = computed(() => (
  snapshot.value?.collected_at
    ? displayBrowserDateTime(snapshot.value.collected_at, snapshot.value.collected_at)
    : ''
))

function formatBytes(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return ''
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let amount = value
  let unit = 0
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024
    unit += 1
  }
  return `${amount >= 10 || unit === 0 ? Math.round(amount) : amount.toFixed(1)} ${units[unit]}`
}

function compactItems(value: unknown, limit = 3) {
  if (!Array.isArray(value) || !value.length) return ''
  const items = value.slice(0, limit).map(item => typeof item === 'string' ? item : item && typeof item === 'object' ? String((item as { name?: unknown; mountpoint?: unknown }).name ?? (item as { mountpoint?: unknown }).mountpoint ?? '') : '').filter(Boolean)
  const sep = t('node.control.inventory.listSeparator')
  return `${items.join(sep)}${value.length > limit ? t('node.control.inventory.moreItems', { count: value.length }) : ''}`
}

const inventoryRows = computed(() => {
  const inventory = snapshot.value?.inventory || {}
  const cpu = inventory.cpu as { model?: unknown; physical_count?: unknown; logical_count?: unknown } | undefined
  const gpus = inventory.gpus as unknown[] | undefined
  const disks = inventory.disks as Array<{ mountpoint?: unknown; total_bytes?: unknown }> | undefined
  const runtime = inventory.container_runtime as { name?: unknown; version?: unknown } | undefined
  const security = inventory.security_capabilities as { panel_tls?: unknown; require_mtls?: unknown; signed_actions?: unknown } | undefined
  const listSep = t('node.control.inventory.listSeparator')
  const clauseSep = t('node.control.inventory.clauseSeparator')
  const cpuSummary = cpu && typeof cpu === 'object'
    ? t('node.control.inventory.cpuSummary', {
        model: typeof cpu.model === 'string' && cpu.model ? cpu.model : t('node.control.inventory.values.unknown'),
        physical: typeof cpu.physical_count === 'number' ? cpu.physical_count : 0,
        logical: typeof cpu.logical_count === 'number' ? cpu.logical_count : 0,
      })
    : ''
  const diskSummary = Array.isArray(disks) && disks.length
    ? disks.slice(0, 3).map(item => `${typeof item.mountpoint === 'string' ? item.mountpoint : '?'} ${formatBytes(item.total_bytes)}`).join(clauseSep) + (disks.length > 3 ? t('node.control.inventory.moreDisks', { count: disks.length }) : '')
    : ''
  const runtimeSummary = runtime && typeof runtime.name === 'string' && runtime.name
    ? `${runtime.name}${typeof runtime.version === 'string' && runtime.version ? ` ${runtime.version}` : ''}`
    : ''
  const securitySummary = security
    ? t('node.control.inventory.securitySummary', {
        tls: security.panel_tls ? t('node.control.inventory.values.enabled') : t('node.control.inventory.values.disabled'),
        mtls: security.require_mtls ? t('node.control.inventory.values.required') : t('node.control.inventory.values.notRequired'),
        signed: security.signed_actions ? t('node.control.inventory.values.enabled') : t('node.control.inventory.values.disabled'),
      })
    : ''
  const acceleratorList = Array.isArray(gpus) ? gpus : []
  const acceleratorItems = acceleratorList.length
    ? acceleratorList.slice(0, 3).map(acceleratorLabel).filter(Boolean).join(listSep) + (acceleratorList.length > 3 ? t('node.control.inventory.moreItems', { count: acceleratorList.length }) : '')
    : ''
  const acceleratorVendors = acceleratorVendorSummary(acceleratorList)
  const acceleratorBackends = [...new Set(
    acceleratorList
      .map(item => (item && typeof item === 'object' ? acceleratorBackendLabel((item as { accelerator_backend?: unknown }).accelerator_backend) : ''))
      .filter(Boolean),
  )].join(listSep)
  const acceleratorSdk = [...new Set(
    acceleratorList
      .map(item => {
        if (!item || typeof item !== 'object') return ''
        const record = item as { sdk_family?: unknown; sdk_version?: unknown }
        const family = typeof record.sdk_family === 'string' ? record.sdk_family.trim() : ''
        const version = typeof record.sdk_version === 'string' ? record.sdk_version.trim() : ''
        if (!family && !version) return ''
        return `${acceleratorBackendLabel(family) || family}${version ? ` ${version}` : ''}`.trim()
      })
      .filter(Boolean),
  )].join(listSep)
  const acceleratorMemory = formatBytes(acceleratorList.reduce((total: number, item) => {
    if (!item || typeof item !== 'object') return total
    const record = item as { memory_total_mib?: unknown; memory_mib?: unknown }
    const value = typeof record.memory_total_mib === 'number' ? record.memory_total_mib : record.memory_mib
    return typeof value === 'number' && Number.isFinite(value) ? total + value * 1024 * 1024 : total
  }, 0))
  return [
    [t('node.control.inventory.fields.hostname'), inventory.hostname],
    [t('node.control.inventory.fields.system'), inventory.system],
    [t('node.control.inventory.fields.release'), inventory.release],
    [t('node.control.inventory.fields.kernel'), inventory.kernel],
    [t('node.control.inventory.fields.architecture'), inventory.architecture],
    [t('node.control.inventory.fields.cpu'), cpuSummary || inventory.cpu_count],
    [t('node.control.inventory.fields.memory'), formatBytes(inventory.memory_total_bytes)],
    [t('node.control.inventory.fields.accelerator'), acceleratorItems],
    [t('node.control.inventory.fields.acceleratorVendor'), acceleratorVendors],
    [t('node.accelerator.fields.memory'), acceleratorMemory],
    [t('node.accelerator.fields.backend'), acceleratorBackends],
    [t('node.accelerator.fields.sdk'), acceleratorSdk],
    [t('node.control.inventory.fields.mig'), inventory.mig_enabled === true ? t('node.control.inventory.values.enabled') : inventory.mig_enabled === false ? t('node.control.inventory.values.disabled') : ''],
    [t('node.control.inventory.fields.disks'), diskSummary],
    [t('node.control.inventory.fields.networkInterfaces'), compactItems(inventory.network_interfaces)],
    [t('node.control.inventory.fields.containerRuntime'), runtimeSummary],
    [t('node.control.inventory.fields.agentVersion'), inventory.agent_version],
    [t('node.control.inventory.fields.timeSync'), inventory.time_synchronization_state],
    [t('node.control.inventory.fields.transportSecurity'), securitySummary],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '')
})
const maintenanceRelatedChanges = computed(() => history.value.reduce((total, item) => total + item.maintenance_related_changes, 0))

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
      getNodeInventoryApi(props.nodeUuid),
      listNodeInventoryHistoryApi(props.nodeUuid),
    ])
    snapshot.value = dataOf<NodeInventorySnapshot>(snapshotResponse)
    history.value = dataOf<{ items?: NodeInventoryHistoryItem[] }>(historyResponse)?.items || []
    selectedSnapshotId.value = snapshot.value?.snapshot_id || currentSnapshotId.value
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.inventory.messages.loadFailed'))
  } finally {
    loading.value = false
  }
}

async function collect() {
  if (!props.nodeUuid || !props.online) return
  collecting.value = true
  try {
    await collectNodeInventoryApi(props.nodeUuid, crypto.randomUUID())
    message.showSuccess(null, t('node.control.inventory.messages.collectDispatched'))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.inventory.messages.collectFailed'))
  } finally {
    collecting.value = false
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
    snapshot.value = dataOf<NodeInventorySnapshot>(await getNodeInventoryHistorySnapshotApi(props.nodeUuid, snapshotId))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.inventory.messages.historyLoadFailed'))
  } finally {
    loading.value = false
  }
}

function handleSnapshotSelect(value: string) {
  if (!value) return
  void viewHistory(value)
}

function returnToLatest() {
  void refresh()
}

async function refreshAll() {
  await Promise.all([refresh(), gpuHealthRef.value?.refresh?.()])
}

onMounted(refresh)
defineExpose({ refresh: refreshAll, viewHistory })
</script>

<template>
  <v-card class="node-inventory-panel" variant="tonal">
    <v-card-title class="text-subtitle-1 d-flex align-center justify-space-between flex-wrap ga-2">
      <span>{{ $t('node.control.inventory.title') }}</span>
      <div class="d-flex align-center flex-wrap ga-2">
        <v-select
          v-if="historySelectOptions.length > 1"
          v-model="selectedSnapshotId"
          data-testid="inventory-history-select"
          :items="historySelectOptions"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.inventory.historyLabel')"
          style="min-width: 240px; max-width: 320px"
          @update:model-value="handleSnapshotSelect"
        />
        <v-btn v-permission="'node.inventory.collect'" data-testid="inventory-collect" size="small" color="primary" :disabled="!online" :loading="collecting" @click="collect">{{ $t('node.control.inventory.actions.collect') }}</v-btn>
        <v-btn data-testid="inventory-refresh" size="small" variant="tonal" :loading="loading" @click="refresh">{{ $t('node.control.inventory.actions.refresh') }}</v-btn>
      </div>
    </v-card-title>
    <v-card-text class="node-inventory-panel__body">
      <v-alert
        v-if="viewingHistorical"
        data-testid="inventory-historical-banner"
        type="warning"
        variant="tonal"
        density="compact"
      >
        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <span>{{ $t('node.control.inventory.historicalBanner', { snapshot: formattedCollectedAt || selectedSnapshotId }) }}</span>
          <v-btn size="x-small" color="warning" variant="flat" data-testid="inventory-return-latest" @click="returnToLatest">
            {{ $t('node.control.inventory.actions.returnToLatest') }}
          </v-btn>
        </div>
      </v-alert>

      <v-alert v-if="!online" density="compact" type="warning" variant="tonal">{{ $t('node.control.inventory.messages.offline') }}</v-alert>
      <div v-else-if="snapshot?.status === 'none'" class="node-inventory-panel__empty" data-testid="inventory-empty-state">
        <StateIllustration name="no-inventory" :width="96" class="mx-0" />
        <span>{{ $t('node.control.inventory.messages.empty') }}</span>
      </div>
      <template v-else>
        <div class="d-flex flex-wrap ga-3 node-inventory-panel__meta">
          <span v-if="formattedCollectedAt">{{ $t('node.control.inventory.meta.collectedAt', { time: formattedCollectedAt }) }}</span>
          <span v-if="history.length">{{ $t('node.control.inventory.meta.historySummary', { count: history.length, maintenanceChanges: maintenanceRelatedChanges }) }}</span>
        </div>
        <div v-if="inventoryRows.length" class="node-inventory-panel__grid">
          <template v-for="row in inventoryRows" :key="String(row[0])">
            <span>{{ row[0] }}</span><strong>{{ row[1] }}</strong>
          </template>
        </div>
        <v-list v-if="snapshot?.changes?.length" density="compact" class="node-inventory-panel__changes">
          <v-list-item v-for="change in snapshot.changes" :key="change.field" :title="change.field" :subtitle="`${String(change.before?.value ?? $t('node.control.inventory.values.unset'))} -> ${String(change.after?.value ?? $t('node.control.inventory.values.unset'))}`">
            <template #append><v-chip v-if="change.maintenance_context?.maintenance_window_id" color="success" size="small">{{ $t('node.control.inventory.changes.maintenanceRelated') }}</v-chip><v-chip :color="change.severity === 'warning' ? 'warning' : 'info'" size="small">{{ change.severity === 'warning' ? $t('node.control.inventory.changes.warning') : $t('node.control.inventory.changes.recorded') }}</v-chip></template>
          </v-list-item>
        </v-list>
      </template>
      <!-- GPU 拓扑与 ECC 健康：与资产清单同源展示，避免另开入口才能看到 -->
      <NodeGpuHealthPanel ref="gpuHealthRef" :node-uuid="nodeUuid" :online="online" />
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-inventory-panel__body { display: grid; gap: 12px; }
.node-inventory-panel__meta { color: rgba(var(--v-theme-on-surface), .62); font-size: 12px; }
.node-inventory-panel__grid { display: grid; grid-template-columns: minmax(96px, .35fr) 1fr; gap: 8px 16px; }
.node-inventory-panel__grid span { color: rgba(var(--v-theme-on-surface), .62); }
.node-inventory-panel__grid strong { overflow-wrap: anywhere; }
.node-inventory-panel__changes { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }
.node-inventory-panel__empty {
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
