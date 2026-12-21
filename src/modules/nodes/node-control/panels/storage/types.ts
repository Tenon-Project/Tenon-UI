export interface StoragePartition {
  name: string
  size_bytes: number | null
  fstype: string
  mount_point: string
  partition_type: string
}

export interface StorageDevice {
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

export interface StorageNetworkMount {
  kind: string
  source: string
  mount_point: string
  options: string
}

export interface StorageInventory {
  snapshot_id: string
  collected_at: string
  platform: string
  elevated: boolean
  devices: StorageDevice[]
  raids: Array<Record<string, unknown>>
  network_mounts: StorageNetworkMount[]
  warnings: string[]
}

export interface StorageHealthSample {
  device_fingerprint: string
  status: string
  temperature_c: number | null
  power_on_hours: number | null
  wear_level_percent: number | null
  reallocated_sectors: number | null
  collected_at?: string
}

export interface StorageReservation {
  reservation_id: string
  mount_point: string
  owner_plugin: string
  owner_ref: string
  reserved_bytes: number
  used_bytes: number
}

export interface StorageConfigView {
  data_root: string
  applied_root: string
  previous_root: string
  migration_state: string
  latest_change: { status: string; target_root: string; error_message: string } | null
}

export interface StorageRaidRow {
  key: string
  name: string
  uniqueId: string
  kind: string
  kindLabel: string
  state: string
  members: string[]
  membersLabel: string
}

export interface StorageOperationChoice {
  value: string
  labelKey: string
}

export interface SelectableStorageDevice {
  fingerprint: string
  label: string
}

export interface StorageOperationSubmitPayload {
  operation: string
  target_fingerprint: string
  payload: Record<string, unknown>
  confirmation?: string
  code?: string
}

export const REVERSIBLE_OPERATIONS: readonly StorageOperationChoice[] = [
  { value: 'mount_device', labelKey: 'node.storage.operations.mount' },
  { value: 'unmount_device', labelKey: 'node.storage.operations.unmount' },
]

export const DESTRUCTIVE_OPERATIONS: readonly StorageOperationChoice[] = [
  { value: 'format_device', labelKey: 'node.storage.operations.format' },
  { value: 'create_partition', labelKey: 'node.storage.operations.createPartition' },
  { value: 'delete_partition', labelKey: 'node.storage.operations.deletePartition' },
]

export const RAID_KIND_LABELS: Record<string, string> = {
  mdadm: 'Linux mdadm',
  zfs: 'ZFS',
  appleraid: 'AppleRAID',
  storage_spaces: 'Storage Spaces',
}

export const OPERATION_LABEL_KEYS: Record<string, string> = {
  mount_device: 'node.storage.operations.mount',
  unmount_device: 'node.storage.operations.unmount',
  format_device: 'node.storage.operations.format',
  create_partition: 'node.storage.operations.createPartition',
  delete_partition: 'node.storage.operations.deletePartition',
  destroy_raid: 'node.storage.operations.destroyRaid',
  destroy_zpool: 'node.storage.operations.destroyRaid',
}

export const OPERATION_STATUS_KEYS: Record<string, string> = {
  pending: 'node.storage.operationStatus.pending',
  waiting_approval: 'node.storage.operationStatus.waitingApproval',
  sent: 'node.storage.operationStatus.sent',
  running: 'node.storage.operationStatus.running',
  succeeded: 'node.storage.operationStatus.succeeded',
  failed: 'node.storage.operationStatus.failed',
  cancelled: 'node.storage.operationStatus.cancelled',
}

export function formatStorageBytes(value: number | null | undefined): string {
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

export function storageHealthRank(status?: string): number {
  if (status === 'failed') return 0
  if (status === 'warning') return 1
  if (status === 'passed') return 2
  return 3
}

export function storageHealthColor(status?: string): string {
  if (status === 'passed') return 'success'
  if (status === 'warning') return 'warning'
  if (status === 'failed') return 'error'
  return 'default'
}

export function raidConfirmationCode(name: string): string {
  const seed = Array.from(name)
    .filter((ch) => /[A-Za-z0-9]/.test(ch))
    .join('')
  if (!seed) return '000000'
  return seed.toUpperCase().slice(0, 6).padEnd(6, '0')
}

export function canDestroyRaid(raid: { kind: string }): boolean {
  return raid.kind in RAID_KIND_LABELS
}
