<script setup lang="ts">
/**
 * 节点存储面板：容量总览、磁盘清单、健康、RAID/网络存储、数据目录、空间预留。
 * 破坏性操作始终走独立确认对话框，需要设备指纹后 6 位。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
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
import type { NodeControlBaseInfo } from '../protocol'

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

interface StoragePartition {
  name: string
  size_bytes: number | null
  fstype: string
  mount_point: string
  partition_type: string
}

interface StorageDevice {
  fingerprint: string
  device_path: string
  model: string
  serial: string
  size_bytes: number | null
  rotational: boolean | null
  transport: string
  device_type: string
  mount_point: string
  partitions: StoragePartition[]
  writable: boolean
}

interface StorageInventory {
  snapshot_id: string
  collected_at: string
  platform: string
  elevated: boolean
  devices: StorageDevice[]
  raids: Array<Record<string, unknown>>
  network_mounts: Array<Record<string, unknown>>
  warnings: string[]
}

interface StorageHealthSample {
  device_fingerprint: string
  status: string
  temperature_c: number | null
  power_on_hours: number | null
  wear_level_percent: number | null
  reallocated_sectors: number | null
  collected_at?: string
}

interface StorageReservation {
  reservation_id: string
  mount_point: string
  owner_plugin: string
  owner_ref: string
  reserved_bytes: number
  used_bytes: number
}

interface StorageConfigView {
  data_root: string
  applied_root: string
  previous_root: string
  migration_state: string
  latest_change: { status: string; target_root: string; error_message: string } | null
}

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
const tab = ref<'devices' | 'health' | 'config' | 'reservations'>('devices')

const search = ref('')
const sortKey = ref<'model' | 'size_bytes' | 'transport' | 'health'>('model')
const sortDesc = ref(false)

const totalCapacity = computed(() => (inventory.value?.devices || [])
  .reduce((sum, device) => sum + (device.size_bytes || 0), 0))

const healthIssues = computed(() => Object.values(healthByFingerprint.value)
  .filter((sample) => sample.status === 'warning' || sample.status === 'failed'))

const filteredDevices = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  const devices = (inventory.value?.devices || []).filter((device) => {
    if (!keyword) return true
    return [device.model, device.serial, device.device_path, device.transport]
      .some((value) => String(value || '').toLowerCase().includes(keyword))
  })
  const sorted = [...devices].sort((left, right) => {
    if (sortKey.value === 'size_bytes') return (left.size_bytes || 0) - (right.size_bytes || 0)
    if (sortKey.value === 'health') {
      return healthRank(left.fingerprint) - healthRank(right.fingerprint)
    }
    return String(left[sortKey.value] || '').localeCompare(String(right[sortKey.value] || ''))
  })
  return sortDesc.value ? sorted.reverse() : sorted
})

function healthRank(fingerprint: string): number {
  const status = healthByFingerprint.value[fingerprint]?.status
  if (status === 'failed') return 0
  if (status === 'warning') return 1
  if (status === 'passed') return 2
  return 3
}

function healthColor(fingerprint: string): string {
  const status = healthByFingerprint.value[fingerprint]?.status
  if (status === 'passed') return 'success'
  if (status === 'warning') return 'warning'
  if (status === 'failed') return 'error'
  return 'default'
}

function healthLabel(fingerprint: string): string {
  const status = healthByFingerprint.value[fingerprint]?.status
  if (!status || status === 'unknown') return t('node.storage.health.unknown')
  return t(`node.storage.health.${status}`)
}

function formatBytes(value: number | null | undefined): string {
  if (value === null || value === undefined || value <= 0) return '-'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let size = value
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${size.toFixed(size >= 10 || index === 0 ? 0 : 1)} ${units[index]}`
}

function deviceUsage(fingerprint: string): number | null {
  const sample = healthByFingerprint.value[fingerprint]
  // 磨损未知必须显示"未知"而不是 0%：0% 是"已测量且为 0"，与"没有采样"
  // 语义完全不同，混用会让运维以为新盘已确认无磨损。
  const value = sample?.wear_level_percent
  return typeof value === 'number' ? value : null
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
  } catch (error) {
    inventoryError.value = t('node.storage.messages.loadFailed')
    showRequestError(message, null, error)
  } finally {
    loadingInventory.value = false
  }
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
    activeOperations.value = rows.filter((row) => ['pending', 'waiting_approval', 'sent'].includes(String(row.status)))
  } catch {
    activeOperations.value = []
  }
}

async function refreshNow(): Promise<void> {
  if (!targetNodeUuid.value || busy.value) return
  busy.value = true
  try {
    await collectNodeStorageInventoryApi(targetNodeUuid.value, crypto.randomUUID())
    // 采集是异步回执：给节点几秒写入后再读，避免刚下发就读到旧快照。
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500))
      const response = await getNodeStorageInventoryApi(targetNodeUuid.value)
      if (response.data?.data?.inventory?.collected_at && !response.data?.data?.stale) break
    }
    await loadInventory()
    message.showSuccess(null, t('node.storage.messages.refreshed'))
  } catch (error) {
    showRequestError(message, null, error)
  } finally {
    busy.value = false
  }
}

// ---------------------------------------------------------------- 操作对话框

const operationDialog = ref(false)
const operationKind = ref('mount_device')
const operationFingerprint = ref('')
const operationMountPoint = ref('')
const operationReadOnly = ref(false)
const operationConfirmation = ref('')
const operationSubmitting = ref(false)
const operationPreview = ref<Record<string, unknown> | null>(null)
// 破坏性操作的表单字段：节点侧要求闭集枚举与具体数值，缺一项就会被拒。
const formatFilesystem = ref('ext4')
const formatLabel = ref('data')
const operationSizeGb = ref(10)
const operationPartitionNumber = ref(1)
const stepUpCode = ref('')

// 文件系统选项按**目标节点平台**给出：Windows 节点只接受 NTFS/ReFS，
// 给 Linux 选项会让用户选中后被节点拒（S9 的用户可见断链）。
const LINUX_FILESYSTEMS = ['ext4', 'xfs', 'btrfs', 'f2fs']
const WINDOWS_FILESYSTEMS = ['NTFS', 'ReFS']
const filesystemChoices = computed<string[]>(() =>
  inventory.value?.platform === 'windows' ? WINDOWS_FILESYSTEMS : LINUX_FILESYSTEMS,
)

const destructiveOperations = [
  { value: 'format_device', labelKey: 'node.storage.operations.format' },
  { value: 'create_partition', labelKey: 'node.storage.operations.createPartition' },
  { value: 'delete_partition', labelKey: 'node.storage.operations.deletePartition' },
]

const reversibleOperations = [
  { value: 'mount_device', labelKey: 'node.storage.operations.mount' },
  { value: 'unmount_device', labelKey: 'node.storage.operations.unmount' },
]

function openOperation(kind: string, device?: StorageDevice): void {
  operationKind.value = kind
  operationFingerprint.value = device?.fingerprint || ''
  operationMountPoint.value = device?.mount_point || ''
  operationReadOnly.value = false
  operationConfirmation.value = ''
  stepUpCode.value = ''
  operationPreview.value = null
  operationDialog.value = true
}

const requiresFingerprint = computed(() => !['unmount_device'].includes(operationKind.value))

// ---------------------------------------------------------------- RAID 阵列

/** 阵列后端类型 → 展示名（不暴露内部 kind 常量给用户）。 */
const RAID_KIND_LABELS: Record<string, string> = {
  mdadm: 'Linux mdadm',
  zfs: 'ZFS',
  appleraid: 'AppleRAID',
  storage_spaces: 'Storage Spaces',
}

const raidRows = computed(() => (inventory.value?.raids || []).map((raid, index) => {
  const name = String(raid.name || '')
  const uniqueId = String(raid.unique_id || '')
  const rawMembers = Array.isArray(raid.members) ? raid.members : []
  const members = rawMembers.filter((item): item is string => typeof item === 'string')
  return {
    // 稳定标识优先做 key：同名阵列（如两个都叫 data 的池）不能撞 key。
    key: uniqueId || `${name}:${index}`,
    name,
    uniqueId,
    kind: String(raid.kind || ''),
    kindLabel: RAID_KIND_LABELS[String(raid.kind || '')] || String(raid.kind || ''),
    state: String(raid.state || ''),
    members,
    // 成员可能很多，表格里截断展示，完整清单在销毁对话框里核对。
    membersLabel: members.length > 4
      ? `${members.slice(0, 4).join(', ')} +${members.length - 4}`
      : members.join(', ') || '—',
  }
}))

/**
 * 销毁确认码：与节点侧 `_raid_confirmation_seed` 同一规则。
 *
 * 取阵列名里的 ASCII 字母数字、转大写、截断 6 位、右补 0；无 ASCII 字符时
 * 固定 000000。必须让用户能自己算出来并在输入框旁核对。
 */
function raidConfirmationCode(name: string): string {
  const seed = Array.from(name)
    .filter((ch) => /[A-Za-z0-9]/.test(ch))
    .join('')
  if (!seed) return '000000'
  return seed.toUpperCase().slice(0, 6).padEnd(6, '0')
}

function canDestroyRaid(raid: { kind: string }): boolean {
  // 只有本系统能管理的四类后端才提供销毁入口。
  return raid.kind in RAID_KIND_LABELS
}

const raidDestroyDialog = ref(false)
const raidDestroyTarget = ref<{ name: string; uniqueId: string; kind: string; members: string[] } | null>(null)
const raidDestroyCode = ref('')
const raidDestroyOtp = ref('')
const raidDestroyError = ref('')
const raidDestroySubmitting = ref(false)

function openRaidDestroy(raid: { name: string; uniqueId: string; kind: string; members: string[] }): void {
  raidDestroyTarget.value = raid
  raidDestroyCode.value = ''
  raidDestroyOtp.value = ''
  raidDestroyError.value = ''
  raidDestroyDialog.value = true
}

async function submitRaidDestroy(): Promise<void> {
  const target = raidDestroyTarget.value
  if (!target || !targetNodeUuid.value || raidDestroySubmitting.value) return
  const expected = raidConfirmationCode(target.name)
  if (raidDestroyCode.value.trim().toUpperCase() !== expected) {
    raidDestroyError.value = t('node.storage.raids.confirmationMismatch')
    return
  }
  raidDestroyError.value = ''
  raidDestroySubmitting.value = true
  try {
    // kind 决定下发哪个节点操作：md/zfs 有独立操作名，其余按统一 destroy_raid。
    const operation = target.kind === 'zfs' ? 'destroy_zpool' : 'destroy_raid'
    const response = await createNodeStorageOperationApi(targetNodeUuid.value, {
      operation,
      target_fingerprint: expected,
      payload: {
        name: target.name,
        // 稳定标识随请求一起下发：节点据此确认"审批的目标"与"当前解析到的
        // 目标"是同一个对象，防改名后打错盘。
        resolved_unique_id: target.uniqueId,
        confirmation: expected,
      },
      confirmation: expected,
      // 破坏性操作需要 strict 二次验证码；不提交会必然 403 STEP_UP_REQUIRED。
      code: raidDestroyOtp.value,
      idempotency_key: crypto.randomUUID(),
    })
    if (response.data?.data?.approval_required) {
      message.showInfo(null, t('node.storage.messages.approvalPending'))
    } else {
      message.showSuccess(null, t('node.storage.messages.operationSubmitted'))
    }
    raidDestroyDialog.value = false
    await loadInventory()
  } catch (error) {
    showRequestError(message, null, error)
    raidDestroyError.value = ''
  } finally {
    raidDestroySubmitting.value = false
  }
}
const selectableDevices = computed(() => (inventory.value?.devices || [])
  .filter((device) => device.writable && device.fingerprint)
  .map((device) => ({
    fingerprint: device.fingerprint,
    // 只显示可读信息，不下发指纹本身给用户记忆；选择后由 fingerprint 提交。
    label: `${device.model || device.device_path} · ${formatBytes(device.size_bytes)} · ${device.device_path}`,
  })))
const isDestructive = computed(() => destructiveOperations.some((item) => item.value === operationKind.value))
const confirmationHint = computed(() => (
  operationFingerprint.value ? operationFingerprint.value.slice(-6) : ''
))

async function submitOperation(): Promise<void> {
  if (!targetNodeUuid.value || operationSubmitting.value) return
  operationSubmitting.value = true
  try {
    const payload: Record<string, unknown> = {}
    // 节点侧按 payload.device_fingerprint 定位目标（闭集白名单字段名），
    // 顶层 target_fingerprint 只用于审批绑定与预览，两者都要提交。
    if (['mount_device', 'format_device', 'create_partition', 'delete_partition'].includes(operationKind.value)) {
      payload.device_fingerprint = operationFingerprint.value
    }
    if (operationKind.value === 'format_device') {
      // format_device 需 filesystem 与 label 才能通过节点闭集校验。
      payload.filesystem = formatFilesystem.value
      payload.label = formatLabel.value.trim() || 'data'
    }
    if (operationKind.value === 'mount_device') {
      payload.mount_point = operationMountPoint.value
      payload.read_only = operationReadOnly.value
    }
    if (operationKind.value === 'unmount_device') {
      payload.mount_point = operationMountPoint.value
    }
    if (operationKind.value === 'create_partition') {
      payload.size_bytes = Math.floor(operationSizeGb.value * 1024 ** 3)
      payload.label = formatLabel.value.trim()
      payload.partition_table = 'gpt'
    }
    if (operationKind.value === 'delete_partition') {
      payload.partition_number = Math.max(1, Math.floor(operationPartitionNumber.value))
    }
    const response = await createNodeStorageOperationApi(targetNodeUuid.value, {
      operation: operationKind.value,
      target_fingerprint: operationFingerprint.value,
      payload,
      confirmation: isDestructive.value ? operationConfirmation.value : undefined,
      // 破坏性操作还需 strict 二次验证码，服务端会做严格校验。
      code: isDestructive.value ? stepUpCode.value : undefined,
      idempotency_key: crypto.randomUUID(),
    })
    if (response.data?.data?.approval_required) {
      message.showInfo(null, t('node.storage.messages.approvalPending'))
    } else {
      message.showSuccess(null, t('node.storage.messages.operationSubmitted'))
    }
    operationDialog.value = false
    await loadOperations()
  } catch (error) {
    showRequestError(message, null, error)
  } finally {
    operationSubmitting.value = false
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

// ---------------------------------------------------------------- 数据目录

const dataRootDialog = ref(false)
const dataRootInput = ref('')
const dataRootMigrate = ref(false)
const dataRootSubmitting = ref(false)

function openDataRootDialog(): void {
  dataRootInput.value = storageConfig.value?.applied_root || storageConfig.value?.data_root || ''
  dataRootMigrate.value = false
  dataRootDialog.value = true
}

async function submitDataRoot(): Promise<void> {
  if (!targetNodeUuid.value || dataRootSubmitting.value) return
  dataRootSubmitting.value = true
  try {
    await updateNodeStorageConfigApi(targetNodeUuid.value, {
      data_root: dataRootInput.value.trim(),
      migrate_existing: dataRootMigrate.value,
      idempotency_key: crypto.randomUUID(),
    })
    message.showSuccess(null, t('node.storage.messages.configSubmitted'))
    dataRootDialog.value = false
    await loadConfig()
  } catch (error) {
    showRequestError(message, null, error)
  } finally {
    dataRootSubmitting.value = false
  }
}

// ---------------------------------------------------------------- 空间预留

const reservationDialog = ref(false)
const reservationMountPoint = ref('')
const reservationOwner = ref('')
const reservationBytes = ref<number>(10)
const reservationSubmitting = ref(false)

function openReservationDialog(): void {
  reservationMountPoint.value = inventory.value?.devices
    .flatMap((device) => device.partitions)
    .find((part) => part.mount_point)?.mount_point || ''
  reservationOwner.value = ''
  reservationBytes.value = 10
  reservationDialog.value = true
}

async function submitReservation(): Promise<void> {
  if (!targetNodeUuid.value || reservationSubmitting.value) return
  reservationSubmitting.value = true
  try {
    await createNodeStorageReservationApi(targetNodeUuid.value, {
      mount_point: reservationMountPoint.value,
      owner_plugin: reservationOwner.value,
      reserved_bytes: Math.floor(reservationBytes.value * 1024 ** 3),
    })
    message.showSuccess(null, t('node.storage.messages.reservationCreated'))
    reservationDialog.value = false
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

let timer: ReturnType<typeof setInterval> | null = null

watch(targetNodeUuid, () => { void loadInventory() }, { immediate: true })

// 平台变化后把已选文件系统纠正到合法集合内，否则会带着上一台节点的
// Linux 值提交给 Windows 节点。
watch(filesystemChoices, (choices) => {
  if (!choices.includes(formatFilesystem.value)) {
    formatFilesystem.value = choices[0] ?? ''
  }
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <div class="storage-panel">
    <v-alert v-if="!online" type="info" variant="tonal">
      {{ $t('node.storage.messages.offline') }}
    </v-alert>

    <v-alert v-if="inventoryError" type="error" variant="tonal" class="mb-4">
      {{ inventoryError }}
    </v-alert>

    <v-alert v-else-if="inventory?.warnings?.length" type="warning" variant="tonal" class="mb-4">
      {{ $t('node.storage.messages.partialData') }}
    </v-alert>

    <div class="storage-toolbar">
      <div class="storage-summary">
        <span>{{ $t('node.storage.summary.devices', { count: inventory?.devices?.length || 0 }) }}</span>
        <span>{{ $t('node.storage.summary.capacity', { size: formatBytes(totalCapacity) }) }}</span>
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

    <v-progress-linear v-if="loadingInventory" indeterminate class="mb-4" />

    <v-tabs v-model="tab" density="comfortable">
      <v-tab value="devices">{{ $t('node.storage.tabs.devices') }}</v-tab>
      <v-tab value="health">{{ $t('node.storage.tabs.health') }}</v-tab>
      <v-tab value="raids">{{ $t('node.storage.tabs.raids') }}</v-tab>
      <v-tab value="config">{{ $t('node.storage.tabs.config') }}</v-tab>
      <v-tab value="reservations">{{ $t('node.storage.tabs.reservations') }}</v-tab>
    </v-tabs>

    <v-window v-model="tab" class="mt-4">
      <v-window-item value="raids">
        <v-alert
          v-if="!raidRows.length"
          type="info"
          variant="tonal"
          density="compact"
          class="mb-4"
        >
          {{ $t('node.storage.raids.empty') }}
        </v-alert>
        <v-table v-else density="compact">
          <thead>
            <tr>
              <th>{{ $t('node.storage.columns.raidName') }}</th>
              <th>{{ $t('node.storage.columns.raidKind') }}</th>
              <th>{{ $t('node.storage.columns.raidState') }}</th>
              <th>{{ $t('node.storage.columns.raidMembers') }}</th>
              <th class="text-right">{{ $t('node.storage.columns.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="raid in raidRows" :key="raid.key">
              <td class="storage-config__value">{{ raid.name }}</td>
              <td>{{ raid.kindLabel }}</td>
              <td>
                <v-chip size="small" variant="tonal">{{ raid.state || '—' }}</v-chip>
              </td>
              <td class="storage-config__value">{{ raid.membersLabel }}</td>
              <td class="text-right">
                <v-btn
                  size="small"
                  color="error"
                  variant="text"
                  :disabled="!canDestroyRaid(raid)"
                  @click="openRaidDestroy(raid)"
                >
                  {{ $t('node.storage.operations.destroyRaid') }}
                </v-btn>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-window-item>
      <v-window-item value="devices">
        <v-text-field
          v-model="search"
          density="compact"
          :placeholder="$t('node.storage.searchPlaceholder')"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
          hide-details
          class="mb-4"
        />
        <v-data-table
          :headers="[
            { title: $t('node.storage.columns.model'), key: 'model' },
            { title: $t('node.storage.columns.size'), key: 'size_bytes' },
            { title: $t('node.storage.columns.type'), key: 'device_type' },
            { title: $t('node.storage.columns.transport'), key: 'transport' },
            { title: $t('node.storage.columns.mountPoint'), key: 'mount_point' },
            { title: $t('node.storage.columns.health'), key: 'health' },
            { title: '', key: 'actions', sortable: false },
          ]"
          :items="filteredDevices"
          :loading="loadingInventory"
          item-value="fingerprint"
          density="compact"
        >
          <template #item.size_bytes="{ item }">{{ formatBytes(item.size_bytes) }}</template>
          <template #item.mount_point="{ item }">
            <span v-if="item.mount_point">{{ item.mount_point }}</span>
            <span v-else class="text-medium-emphasis">-</span>
          </template>
          <template #item.health="{ item }">
            <v-chip :color="healthColor(item.fingerprint)" size="small" variant="tonal">
              {{ healthLabel(item.fingerprint) }}
            </v-chip>
          </template>
          <template #item.actions="{ item }">
            <v-menu>
              <template #activator="{ props: menuProps }">
                <v-btn icon="mdi-dots-horizontal" size="small" variant="text" v-bind="menuProps" />
              </template>
              <v-list density="compact">
                <v-list-item
                  v-for="action in reversibleOperations"
                  :key="action.value"
                  :disabled="!online"
                  @click="openOperation(action.value, item)"
                >
                  <v-list-item-title>{{ $t(action.labelKey) }}</v-list-item-title>
                </v-list-item>
              </v-list>
            </v-menu>
          </template>
          <template #no-data>
            <div class="storage-empty">{{ $t('node.storage.messages.empty') }}</div>
          </template>
        </v-data-table>
      </v-window-item>

      <v-window-item value="health">
        <v-table density="compact">
          <thead>
            <tr>
              <th>{{ $t('node.storage.columns.model') }}</th>
              <th>{{ $t('node.storage.columns.status') }}</th>
              <th>{{ $t('node.storage.columns.temperature') }}</th>
              <th>{{ $t('node.storage.columns.wear') }}</th>
              <th>{{ $t('node.storage.columns.powerOnHours') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="device in inventory?.devices || []" :key="device.fingerprint">
              <td>{{ device.model || device.device_path }}</td>
              <td>
                <v-chip :color="healthColor(device.fingerprint)" size="small" variant="tonal">
                  {{ healthLabel(device.fingerprint) }}
                </v-chip>
              </td>
              <td>{{ healthByFingerprint[device.fingerprint]?.temperature_c ?? '-' }}</td>
              <td>
                {{ deviceUsage(device.fingerprint) === null
                  ? $t('node.storage.health.wearUnknown')
                  : `${deviceUsage(device.fingerprint)}%` }}
              </td>
              <td>{{ healthByFingerprint[device.fingerprint]?.power_on_hours ?? '-' }}</td>
            </tr>
          </tbody>
        </v-table>
        <div v-if="!inventory?.devices?.length" class="storage-empty">
          {{ $t('node.storage.messages.empty') }}
        </div>
      </v-window-item>

      <v-window-item value="config">
        <div class="storage-config">
          <div>
            <div class="storage-config__label">{{ $t('node.storage.config.appliedRoot') }}</div>
            <div class="storage-config__value">{{ storageConfig?.applied_root || storageConfig?.data_root || '-' }}</div>
          </div>
          <div>
            <div class="storage-config__label">{{ $t('node.storage.config.desiredRoot') }}</div>
            <div class="storage-config__value">{{ storageConfig?.data_root || '-' }}</div>
          </div>
          <div>
            <div class="storage-config__label">{{ $t('node.storage.config.migrationState') }}</div>
            <v-chip size="small" variant="tonal">{{ storageConfig?.migration_state || 'idle' }}</v-chip>
          </div>
          <v-alert
            v-if="storageConfig?.latest_change?.error_message"
            type="error"
            variant="tonal"
          >
            {{ storageConfig.latest_change.error_message }}
          </v-alert>
          <v-btn
            prepend-icon="mdi-folder-cog-outline"
            variant="tonal"
            :disabled="!online"
            @click="openDataRootDialog"
          >
            {{ $t('node.storage.actions.changeRoot') }}
          </v-btn>
        </div>
      </v-window-item>

      <v-window-item value="reservations">
        <div class="reservation-toolbar">
          <v-btn
            prepend-icon="mdi-plus"
            variant="tonal"
            :disabled="!online"
            @click="openReservationDialog"
          >
            {{ $t('node.storage.actions.createReservation') }}
          </v-btn>
        </div>
        <v-table density="compact">
          <thead>
            <tr>
              <th>{{ $t('node.storage.columns.mountPoint') }}</th>
              <th>{{ $t('node.storage.columns.owner') }}</th>
              <th>{{ $t('node.storage.columns.reserved') }}</th>
              <th>{{ $t('node.storage.columns.used') }}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in reservations" :key="row.reservation_id">
              <td>{{ row.mount_point }}</td>
              <td>{{ row.owner_plugin }}<span v-if="row.owner_ref"> / {{ row.owner_ref }}</span></td>
              <td>{{ formatBytes(row.reserved_bytes) }}</td>
              <td>{{ formatBytes(row.used_bytes) }}</td>
              <td class="text-right">
                <v-btn size="small" variant="text" @click="releaseReservation(row.reservation_id)">
                  {{ $t('node.storage.actions.release') }}
                </v-btn>
              </td>
            </tr>
          </tbody>
        </v-table>
        <div v-if="!reservations.length" class="storage-empty">
          {{ $t('node.storage.messages.noReservations') }}
        </div>
      </v-window-item>
    </v-window>

    <v-alert
      v-if="activeOperations.length"
      type="info"
      variant="tonal"
      class="mt-4"
    >
      <div v-for="row in activeOperations" :key="String(row.operation_id)" class="storage-operation-row">
        <span>{{ row.operation }} · {{ row.status }}</span>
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

    <v-dialog v-model="operationDialog" max-width="560">
      <v-card>
        <v-card-title>{{ $t('node.storage.dialogs.operationTitle') }}</v-card-title>
        <v-card-text>
          <v-alert v-if="isDestructive" type="error" variant="tonal" class="mb-4">
            {{ $t('node.storage.dialogs.destructiveWarning') }}
          </v-alert>
          <v-select
            v-model="operationKind"
            :items="[...reversibleOperations, ...destructiveOperations]"
            item-title="labelKey"
            item-value="value"
            :label="$t('node.storage.fields.operation')"
            class="mb-4"
          >
            <template #item="{ props: itemProps, item }">
              <v-list-item v-bind="itemProps" :title="$t(item.raw.labelKey)" />
            </template>
          </v-select>
          <v-select
            v-if="requiresFingerprint"
            v-model="operationFingerprint"
            :items="selectableDevices"
            item-title="label"
            item-value="fingerprint"
            :label="$t('node.storage.fields.targetDevice')"
            :hint="$t('node.storage.fields.targetDeviceHint')"
            persistent-hint
            class="mb-4"
          />
          <v-text-field
            v-if="requiresFingerprint"
            v-model="operationMountPoint"
            :label="$t('node.storage.fields.mountPoint')"
            :placeholder="$t('node.storage.fields.mountPointPlaceholder')"
            class="mb-4"
          />
          <v-text-field
            v-else
            v-model="operationMountPoint"
            :label="$t('node.storage.fields.mountPoint')"
            class="mb-4"
          />
          <v-select
            v-if="operationKind === 'format_device'"
            v-model="formatFilesystem"
            :items="filesystemChoices"
            :label="$t('node.storage.fields.filesystem')"
            class="mb-4"
          />
          <v-text-field
            v-if="operationKind === 'format_device' || operationKind === 'create_partition'"
            v-model="formatLabel"
            :label="$t('node.storage.fields.label')"
            :placeholder="$t('node.storage.fields.labelPlaceholder')"
            class="mb-4"
          />
          <v-text-field
            v-if="operationKind === 'create_partition'"
            v-model.number="operationSizeGb"
            :label="$t('node.storage.fields.sizeGb')"
            type="number"
            min="1"
            class="mb-4"
          />
          <v-text-field
            v-if="operationKind === 'delete_partition'"
            v-model.number="operationPartitionNumber"
            :label="$t('node.storage.fields.partitionNumber')"
            type="number"
            min="1"
            class="mb-4"
          />
          <v-text-field
            v-if="isDestructive"
            v-model="operationConfirmation"
            :hint="$t('node.storage.fields.confirmationHint', { code: confirmationHint })"
            :label="$t('node.storage.fields.confirmation')"
            persistent-hint
            class="mb-4"
          />
          <v-text-field
            v-if="isDestructive"
            v-model="stepUpCode"
            :label="$t('node.storage.fields.stepUpCode')"
            :hint="$t('node.storage.fields.stepUpCodeHint')"
            persistent-hint
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="operationDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn :loading="operationSubmitting" color="primary" @click="submitOperation">
            {{ $t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="dataRootDialog" max-width="560">
      <v-card>
        <v-card-title>{{ $t('node.storage.dialogs.dataRootTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="dataRootInput"
            :label="$t('node.storage.fields.dataRoot')"
            :placeholder="$t('node.storage.fields.dataRootPlaceholder')"
            class="mb-4"
          />
          <v-checkbox
            v-model="dataRootMigrate"
            :label="$t('node.storage.fields.migrateExisting')"
            hide-details
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dataRootDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn :loading="dataRootSubmitting" color="primary" @click="submitDataRoot">
            {{ $t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="reservationDialog" max-width="520">
      <v-card>
        <v-card-title>{{ $t('node.storage.dialogs.reservationTitle') }}</v-card-title>
        <v-card-text>
          <v-select
            v-model="reservationMountPoint"
            :items="(inventory?.devices || []).flatMap(d => d.partitions).filter(p => p.mount_point).map(p => p.mount_point)"
            :label="$t('node.storage.fields.mountPoint')"
            class="mb-4"
          />
          <v-text-field
            v-model="reservationOwner"
            :label="$t('node.storage.fields.owner')"
            class="mb-4"
          />
          <v-text-field
            v-model.number="reservationBytes"
            :label="$t('node.storage.fields.reservedGb')"
            type="number"
            min="1"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="reservationDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn :loading="reservationSubmitting" color="primary" @click="submitReservation">
            {{ $t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="raidDestroyDialog" max-width="640">
      <v-card v-if="raidDestroyTarget">
        <v-card-title>{{ $t('node.storage.raids.destroyTitle') }}</v-card-title>
        <v-card-text>
          <v-alert type="error" variant="tonal" density="compact" class="mb-4">
            {{ $t('node.storage.raids.destroyWarning') }}
          </v-alert>
          <div class="storage-config__row">
            <span class="storage-config__label">{{ $t('node.storage.columns.raidName') }}</span>
            <span class="storage-config__value">{{ raidDestroyTarget.name }}</span>
          </div>
          <div class="storage-config__row">
            <span class="storage-config__label">{{ $t('node.storage.columns.raidKind') }}</span>
            <span class="storage-config__value">{{ RAID_KIND_LABELS[raidDestroyTarget.kind] || raidDestroyTarget.kind }}</span>
          </div>
          <div class="storage-config__row">
            <span class="storage-config__label">{{ $t('node.storage.columns.raidMembers') }}</span>
            <span class="storage-config__value">
              {{ raidDestroyTarget.members.join(', ') || '—' }}
            </span>
          </div>
          <v-text-field
            v-model="raidDestroyCode"
            class="mt-4"
            density="compact"
            variant="outlined"
            :label="$t('node.storage.raids.confirmationLabel')"
            :hint="$t('node.storage.raids.confirmationHint', { code: raidConfirmationCode(raidDestroyTarget.name) })"
            persistent-hint
          />
          <v-text-field
            v-model="raidDestroyOtp"
            class="mt-2"
            density="compact"
            variant="outlined"
            :label="$t('node.storage.fields.stepUpCode')"
            :hint="$t('node.storage.fields.stepUpCodeHint')"
            persistent-hint
          />
          <v-alert v-if="raidDestroyError" type="error" variant="tonal" density="compact" class="mt-2">
            {{ raidDestroyError }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="raidDestroyDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn
            color="error"
            :loading="raidDestroySubmitting"
            @click="submitRaidDestroy"
          >
            {{ $t('node.storage.operations.destroyRaid') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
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

.storage-empty {
  padding: 24px;
  text-align: center;
  color: rgb(var(--v-theme-on-surface-variant));
}

.storage-config {
  display: grid;
  gap: 16px;
  max-width: 720px;
}

.storage-config__label {
  font-size: 0.75rem;
  color: rgb(var(--v-theme-on-surface-variant));
}

.storage-config__value {
  font-family: monospace;
  word-break: break-all;
}

.reservation-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}

.storage-operation-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
</style>
