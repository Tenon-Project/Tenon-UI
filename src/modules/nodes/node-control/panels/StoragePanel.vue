<script setup lang="ts">
/**
 * 节点存储面板：容量总览、磁盘清单、健康、RAID/网络存储、数据目录、空间预留。
 * 破坏性操作始终走独立确认对话框，需要设备指纹后 6 位。
 */
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  cancelNodeStorageOperationApi,
  collectNodeStorageInventoryApi,
  createNodeStorageOperationApi,
  createNodeStorageReservationApi,
  getNodeStorageConfigApi,
  getNodeStorageHealthApi,
  getNodeStorageInventoryApi,
  listNodeStorageOperationsApi,
  listNodeStorageReservationsApi,
  releaseNodeStorageReservationApi,
  updateNodeStorageConfigApi,
} from '@/shared/api/node_manager'
import { showRequestError } from '@/scripts/utils/apiError'
import message from '@/scripts/utils/message'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import type { NodeControlBaseInfo } from '../protocol'
import StorageDevicesTab from './storage/StorageDevicesTab.vue'
import StorageHealthTab from './storage/StorageHealthTab.vue'
import StorageRaidsTab from './storage/StorageRaidsTab.vue'
import StorageConfigTab from './storage/StorageConfigTab.vue'
import StorageReservationsTab from './storage/StorageReservationsTab.vue'
import StorageOperationDialog from './storage/StorageOperationDialog.vue'
import {
  OPERATION_LABEL_KEYS,
  OPERATION_STATUS_KEYS,
  RAID_KIND_LABELS,
  formatStorageBytes,
  type SelectableStorageDevice,
  type StorageConfigView,
  type StorageDevice,
  type StorageHealthSample,
  type StorageInventory,
  type StorageOperationSubmitPayload,
  type StorageRaidRow,
  type StorageReservation,
} from './storage/types'

defineOptions({ name: 'StoragePanel' })

const props = withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
})

const { t } = useI18n()

const targetNodeUuid = computed(() => props.baseInfo?.node_uuid || props.nodeUuid)

const inventory = ref<StorageInventory | null>(null)
const inventoryStale = ref(false)
const loadingInventory = ref(false)
const inventoryError = ref('')
const healthByFingerprint = ref<Record<string, StorageHealthSample>>({})
const reservations = ref<StorageReservation[]>([])
const storageConfig = ref<StorageConfigView | null>(null)
const activeOperations = ref<Array<Record<string, unknown>>>([])
const busy = ref(false)
const tab = ref<'devices' | 'health' | 'raids' | 'config' | 'reservations'>('devices')

const operationDialogOpen = ref(false)
const operationInitialKind = ref('mount_device')
const operationInitialFingerprint = ref('')
const operationInitialMountPoint = ref('')
const operationSubmitting = ref(false)
const raidDestroySubmitting = ref(false)
const dataRootSubmitting = ref(false)
const reservationSubmitting = ref(false)

let refreshAbortController: AbortController | null = null

function abortRefreshPolling(): void {
  if (refreshAbortController) {
    refreshAbortController.abort()
    refreshAbortController = null
  }
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false)
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timeoutId)
      resolve(false)
    }
    const timeoutId = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

const totalCapacity = computed(() => (inventory.value?.devices || [])
  .reduce((sum, device) => sum + (device.size_bytes || 0), 0))

const healthIssues = computed(() => Object.values(healthByFingerprint.value)
  .filter((sample) => sample.status === 'warning' || sample.status === 'failed'))

const selectableDevices = computed<SelectableStorageDevice[]>(() => (inventory.value?.devices || [])
  .filter((device) => device.writable && device.fingerprint)
  .map((device) => ({
    fingerprint: device.fingerprint,
    label: `${device.model || device.device_path} · ${formatStorageBytes(device.size_bytes)} · ${device.device_path}`,
  })))

const raidRows = computed<StorageRaidRow[]>(() => (inventory.value?.raids || []).map((raid, index) => {
  const name = String(raid.name || '')
  const uniqueId = String(raid.unique_id || '')
  const rawMembers = Array.isArray(raid.members) ? raid.members : []
  const members = rawMembers.filter((item): item is string => typeof item === 'string')
  const kind = String(raid.kind || '')
  return {
    key: uniqueId || `${name}:${index}`,
    name,
    uniqueId,
    kind,
    kindLabel: RAID_KIND_LABELS[kind] || kind,
    state: String(raid.state || ''),
    members,
    membersLabel: members.length > 4
      ? `${members.slice(0, 4).join(', ')} +${members.length - 4}`
      : members.join(', ') || '—',
  }
}))

function operationLabel(operation: unknown): string {
  const key = OPERATION_LABEL_KEYS[String(operation || '')]
  return key ? t(key) : String(operation || '')
}

function operationStatusLabel(status: unknown): string {
  const key = OPERATION_STATUS_KEYS[String(status || '')]
  return key ? t(key) : String(status || '')
}

async function loadHealth(): Promise<void> {
  if (!targetNodeUuid.value) return
  try {
    const response = await getNodeStorageHealthApi(targetNodeUuid.value, '', 500)
    const samples = (response.data?.data?.samples || []) as StorageHealthSample[]
    const map: Record<string, StorageHealthSample> = {}
    for (const sample of samples) {
      if (!map[sample.device_fingerprint]) map[sample.device_fingerprint] = sample
    }
    healthByFingerprint.value = map
  } catch {
    healthByFingerprint.value = {}
  }
}

async function loadReservations(): Promise<void> {
  if (!targetNodeUuid.value) return
  try {
    const response = await listNodeStorageReservationsApi(targetNodeUuid.value)
    reservations.value = (response.data?.data?.reservations || []) as StorageReservation[]
  } catch {
    reservations.value = []
  }
}

async function loadConfig(): Promise<void> {
  if (!targetNodeUuid.value) return
  try {
    const response = await getNodeStorageConfigApi(targetNodeUuid.value)
    storageConfig.value = (response.data?.data || null) as StorageConfigView | null
  } catch {
    storageConfig.value = null
  }
}

async function loadOperations(): Promise<void> {
  if (!targetNodeUuid.value) return
  try {
    const response = await listNodeStorageOperationsApi(targetNodeUuid.value)
    const rows = (response.data?.data || []) as Array<Record<string, unknown>>
    activeOperations.value = rows.filter((row) => ['pending', 'waiting_approval', 'sent', 'running'].includes(String(row.status)))
  } catch {
    activeOperations.value = []
  }
}

async function loadInventory(): Promise<void> {
  if (!targetNodeUuid.value) return
  loadingInventory.value = true
  inventoryError.value = ''
  try {
    const response = await getNodeStorageInventoryApi(targetNodeUuid.value)
    const payload = response.data?.data
    inventory.value = payload?.inventory || null
    inventoryStale.value = Boolean(payload?.stale)
    if (inventory.value) {
      await Promise.all([loadHealth(), loadReservations(), loadConfig(), loadOperations()])
    }
    markRefreshed()
  } catch (error) {
    inventoryError.value = t('node.storage.messages.loadFailed')
    showRequestError(message, null, error)
  } finally {
    loadingInventory.value = false
  }
}

async function refreshNow(): Promise<void> {
  if (!targetNodeUuid.value || busy.value) return
  abortRefreshPolling()
  const controller = new AbortController()
  refreshAbortController = controller
  busy.value = true
  try {
    await collectNodeStorageInventoryApi(targetNodeUuid.value, crypto.randomUUID())
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const shouldContinue = await sleepWithAbort(1500, controller.signal)
      if (!shouldContinue || controller.signal.aborted) return
      const response = await getNodeStorageInventoryApi(targetNodeUuid.value)
      if (controller.signal.aborted) return
      if (response.data?.data?.inventory?.collected_at && !response.data?.data?.stale) break
    }
    if (controller.signal.aborted) return
    await loadInventory()
    if (!controller.signal.aborted) {
      message.showSuccess(null, t('node.storage.messages.refreshed'))
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      showRequestError(message, null, error)
    }
  } finally {
    if (refreshAbortController === controller) {
      refreshAbortController = null
    }
    busy.value = false
  }
}

function openOperation(kind: string, device?: StorageDevice): void {
  operationInitialKind.value = kind
  operationInitialFingerprint.value = device?.fingerprint || ''
  operationInitialMountPoint.value = device?.mount_point || ''
  operationDialogOpen.value = true
}

async function handleOperationSubmit(payload: StorageOperationSubmitPayload): Promise<void> {
  if (!targetNodeUuid.value || operationSubmitting.value) return
  operationSubmitting.value = true
  try {
    const response = await createNodeStorageOperationApi(targetNodeUuid.value, {
      ...payload,
      idempotency_key: crypto.randomUUID(),
    })
    if (response.data?.data?.approval_required) {
      message.showInfo(null, t('node.storage.messages.approvalPending'))
    } else {
      message.showSuccess(null, t('node.storage.messages.operationSubmitted'))
    }
    operationDialogOpen.value = false
    await loadOperations()
  } catch (error) {
    showRequestError(message, null, error)
  } finally {
    operationSubmitting.value = false
  }
}

async function handleRaidDestroy(payload: {
  target: { name: string; uniqueId: string; kind: string; members: string[] }
  confirmation: string
  code: string
  onSuccess: () => void
}): Promise<void> {
  if (!targetNodeUuid.value || raidDestroySubmitting.value) return
  raidDestroySubmitting.value = true
  try {
    const operation = payload.target.kind === 'zfs' ? 'destroy_zpool' : 'destroy_raid'
    const response = await createNodeStorageOperationApi(targetNodeUuid.value, {
      operation,
      target_fingerprint: payload.confirmation,
      payload: {
        name: payload.target.name,
        resolved_unique_id: payload.target.uniqueId,
        confirmation: payload.confirmation,
      },
      confirmation: payload.confirmation,
      code: payload.code,
      idempotency_key: crypto.randomUUID(),
    })
    if (response.data?.data?.approval_required) {
      message.showInfo(null, t('node.storage.messages.approvalPending'))
    } else {
      message.showSuccess(null, t('node.storage.messages.operationSubmitted'))
    }
    payload.onSuccess()
    await loadInventory()
  } catch (error) {
    showRequestError(message, null, error)
  } finally {
    raidDestroySubmitting.value = false
  }
}

async function cancelOperation(operationId: string): Promise<void> {
  if (!targetNodeUuid.value) return
  try {
    await cancelNodeStorageOperationApi(targetNodeUuid.value, operationId)
    message.showSuccess(null, t('node.storage.messages.operationCancelled'))
    await loadOperations()
  } catch (error) {
    showRequestError(message, null, error)
  }
}

async function handleDataRootSubmit(payload: {
  data_root: string
  migrate_existing: boolean
  onSuccess: () => void
}): Promise<void> {
  if (!targetNodeUuid.value || dataRootSubmitting.value) return
  dataRootSubmitting.value = true
  try {
    await updateNodeStorageConfigApi(targetNodeUuid.value, {
      data_root: payload.data_root,
      migrate_existing: payload.migrate_existing,
      idempotency_key: crypto.randomUUID(),
    })
    message.showSuccess(null, t('node.storage.messages.configSubmitted'))
    payload.onSuccess()
    await loadConfig()
  } catch (error) {
    showRequestError(message, null, error)
  } finally {
    dataRootSubmitting.value = false
  }
}

async function handleReservationSubmit(payload: {
  mount_point: string
  owner_plugin: string
  reserved_bytes: number
  onSuccess: () => void
}): Promise<void> {
  if (!targetNodeUuid.value || reservationSubmitting.value) return
  reservationSubmitting.value = true
  try {
    await createNodeStorageReservationApi(targetNodeUuid.value, {
      mount_point: payload.mount_point,
      owner_plugin: payload.owner_plugin,
      reserved_bytes: payload.reserved_bytes,
    })
    message.showSuccess(null, t('node.storage.messages.reservationCreated'))
    payload.onSuccess()
    await loadReservations()
  } catch (error) {
    showRequestError(message, null, error)
  } finally {
    reservationSubmitting.value = false
  }
}

async function releaseReservation(reservationId: string): Promise<void> {
  if (!targetNodeUuid.value) return
  try {
    await releaseNodeStorageReservationApi(targetNodeUuid.value, reservationId)
    message.showSuccess(null, t('node.storage.messages.reservationReleased'))
    await loadReservations()
  } catch (error) {
    showRequestError(message, null, error)
  }
}

const { markRefreshed } = usePanelRefresh(
  () => { void loadInventory() },
  { staleMs: 30_000, pause: abortRefreshPolling },
)

watch(targetNodeUuid, () => {
  abortRefreshPolling()
  void loadInventory()
}, { immediate: true })

onDeactivated(() => {
  abortRefreshPolling()
})

onBeforeUnmount(() => {
  abortRefreshPolling()
})
</script>

<template>
  <div class="storage-panel">
    <v-alert v-if="!online" type="info" variant="tonal">
      {{ $t('node.storage.messages.offline') }}
    </v-alert>

    <v-alert v-if="inventoryError" type="error" variant="tonal" class="mb-2">
      {{ inventoryError }}
    </v-alert>

    <v-alert
      v-else-if="inventory?.warnings?.length"
      type="warning"
      variant="tonal"
      class="mb-2"
      data-testid="storage-warnings-alert"
    >
      <div class="font-weight-medium">{{ $t('node.storage.messages.partialData') }}</div>
      <ul class="storage-warnings-list">
        <li v-for="(warning, idx) in inventory.warnings" :key="`${idx}-${warning}`">{{ warning }}</li>
      </ul>
    </v-alert>

    <div class="storage-toolbar">
      <div class="storage-summary">
        <span>{{ $t('node.storage.summary.devices', { count: inventory?.devices?.length || 0 }) }}</span>
        <span>{{ $t('node.storage.summary.capacity', { size: formatStorageBytes(totalCapacity) }) }}</span>
        <v-chip v-if="healthIssues.length" color="warning" size="small" variant="tonal">
          {{ $t('node.storage.summary.healthIssues', { count: healthIssues.length }) }}
        </v-chip>
        <v-chip v-if="inventoryStale" color="default" size="small" variant="tonal">
          {{ $t('node.storage.summary.stale') }}
        </v-chip>
      </div>
      <v-btn
        :loading="busy"
        :disabled="!online"
        prepend-icon="mdi-refresh"
        variant="tonal"
        @click="refreshNow"
      >
        {{ $t('node.storage.actions.refresh') }}
      </v-btn>
    </div>

    <v-alert
      v-if="activeOperations.length"
      type="info"
      variant="tonal"
      density="compact"
      data-testid="storage-active-operations"
    >
      <div v-for="row in activeOperations" :key="String(row.operation_id)" class="storage-operation-row">
        <span>{{ operationLabel(row.operation) }} · {{ operationStatusLabel(row.status) }}</span>
        <v-btn
          v-if="row.status === 'pending'"
          size="small"
          variant="text"
          @click="cancelOperation(String(row.operation_id))"
        >
          {{ $t('node.storage.actions.cancel') }}
        </v-btn>
      </div>
    </v-alert>

    <v-progress-linear v-if="loadingInventory" indeterminate class="mb-2" />

    <v-tabs v-model="tab" density="comfortable">
      <v-tab value="devices">{{ $t('node.storage.tabs.devices') }}</v-tab>
      <v-tab value="health">{{ $t('node.storage.tabs.health') }}</v-tab>
      <v-tab value="raids">{{ $t('node.storage.tabs.raids') }}</v-tab>
      <v-tab value="config">{{ $t('node.storage.tabs.config') }}</v-tab>
      <v-tab value="reservations">{{ $t('node.storage.tabs.reservations') }}</v-tab>
    </v-tabs>

    <v-window v-model="tab" class="mt-2">
      <v-window-item value="devices">
        <StorageDevicesTab
          :devices="inventory?.devices || []"
          :network-mounts="inventory?.network_mounts || []"
          :health-by-fingerprint="healthByFingerprint"
          :loading="loadingInventory"
          :online="online"
          @open-operation="openOperation"
        />
      </v-window-item>

      <v-window-item value="health">
        <StorageHealthTab
          :devices="inventory?.devices || []"
          :health-by-fingerprint="healthByFingerprint"
        />
      </v-window-item>

      <v-window-item value="raids">
        <StorageRaidsTab
          :raids="raidRows"
          :submitting="raidDestroySubmitting"
          @destroy-raid="handleRaidDestroy"
        />
      </v-window-item>

      <v-window-item value="config">
        <StorageConfigTab
          :storage-config="storageConfig"
          :online="online"
          :submitting="dataRootSubmitting"
          @submit-data-root="handleDataRootSubmit"
        />
      </v-window-item>

      <v-window-item value="reservations">
        <StorageReservationsTab
          :reservations="reservations"
          :devices="inventory?.devices || []"
          :online="online"
          :submitting="reservationSubmitting"
          @submit-reservation="handleReservationSubmit"
          @release-reservation="releaseReservation"
        />
      </v-window-item>
    </v-window>

    <StorageOperationDialog
      v-model="operationDialogOpen"
      :initial-kind="operationInitialKind"
      :initial-fingerprint="operationInitialFingerprint"
      :initial-mount-point="operationInitialMountPoint"
      :platform="inventory?.platform || 'linux'"
      :selectable-devices="selectableDevices"
      :submitting="operationSubmitting"
      @submit="handleOperationSubmit"
    />
  </div>
</template>

<style scoped>
.storage-panel {
  display: grid;
  gap: 16px;
}

.storage-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.storage-summary {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  color: rgb(var(--v-theme-on-surface-variant));
}

.storage-warnings-list {
  margin: 6px 0 0;
  padding-inline-start: 18px;
  font-size: 13px;
}

.storage-operation-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
</style>
