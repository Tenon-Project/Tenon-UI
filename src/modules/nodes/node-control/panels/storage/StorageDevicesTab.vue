<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  DESTRUCTIVE_OPERATIONS,
  REVERSIBLE_OPERATIONS,
  formatStorageBytes,
  storageHealthColor,
  storageHealthRank,
  type StorageDevice,
  type StorageHealthSample,
  type StorageNetworkMount,
} from './types'

const props = withDefaults(defineProps<{
  devices: StorageDevice[]
  networkMounts: StorageNetworkMount[]
  healthByFingerprint: Record<string, StorageHealthSample>
  loading?: boolean
  online?: boolean
}>(), {
  loading: false,
  online: false,
})

const emit = defineEmits<{
  (e: 'open-operation', kind: string, device: StorageDevice): void
}>()

const { t } = useI18n()

const search = ref('')
const expanded = ref<string[]>([])

const filteredDevices = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  const list = props.devices.filter((device) => {
    if (!keyword) return true
    return [device.model, device.serial, device.device_path, device.transport, device.mount_point]
      .some((value) => String(value || '').toLowerCase().includes(keyword))
  })
  return [...list].sort((left, right) => (
    storageHealthRank(props.healthByFingerprint[left.fingerprint]?.status)
    - storageHealthRank(props.healthByFingerprint[right.fingerprint]?.status)
    || String(left.model || left.device_path || '').localeCompare(String(right.model || right.device_path || ''))
  ))
})

function deviceRowKey(device: StorageDevice): string {
  return device.device_path || device.fingerprint
}

function healthLabel(fingerprint: string): string {
  const status = props.healthByFingerprint[fingerprint]?.status
  if (!status || status === 'unknown') return t('node.storage.health.unknown')
  return t(`node.storage.health.${status}`)
}

function healthColor(fingerprint: string): string {
  return storageHealthColor(props.healthByFingerprint[fingerprint]?.status)
}
</script>

<template>
  <div class="storage-devices-tab">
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
      v-model:expanded="expanded"
      :headers="[
        { title: '', key: 'data-table-expand', sortable: false },
        { title: $t('node.storage.columns.model'), key: 'model' },
        { title: $t('node.storage.columns.size'), key: 'size_bytes' },
        { title: $t('node.storage.columns.type'), key: 'device_type' },
        { title: $t('node.storage.columns.transport'), key: 'transport' },
        { title: $t('node.storage.columns.mountPoint'), key: 'mount_point' },
        { title: $t('node.storage.columns.health'), key: 'health' },
        { title: '', key: 'actions', sortable: false },
      ]"
      :items="filteredDevices"
      :loading="loading"
      :item-value="deviceRowKey"
      show-expand
      density="compact"
    >
      <template #item.model="{ item }">
        <div class="storage-device-cell">
          <span class="font-weight-medium">{{ item.model || item.device_path }}</span>
          <span v-if="item.device_path && item.model" class="text-caption text-medium-emphasis">
            {{ item.device_path }}
          </span>
        </div>
      </template>

      <template #item.size_bytes="{ item }">{{ formatStorageBytes(item.size_bytes) }}</template>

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
        <v-menu location="bottom end">
          <template #activator="{ props: menuProps }">
            <v-btn
              icon="mdi-dots-horizontal"
              size="small"
              variant="text"
              data-testid="storage-device-actions-btn"
              v-bind="menuProps"
            />
          </template>
          <v-list density="compact" min-width="180">
            <v-list-subheader>{{ $t('node.storage.operations.groupReversible') }}</v-list-subheader>
            <v-list-item
              v-for="action in REVERSIBLE_OPERATIONS"
              :key="action.value"
              :disabled="!online"
              :data-storage-action="action.value"
              @click="emit('open-operation', action.value, item)"
            >
              <v-list-item-title>{{ $t(action.labelKey) }}</v-list-item-title>
            </v-list-item>
            <v-divider class="my-1" />
            <v-list-subheader class="text-error">{{ $t('node.storage.operations.groupDestructive') }}</v-list-subheader>
            <v-list-item
              v-for="action in DESTRUCTIVE_OPERATIONS"
              :key="action.value"
              class="text-error"
              :disabled="!online || !item.writable"
              :data-storage-action="action.value"
              @click="emit('open-operation', action.value, item)"
            >
              <v-list-item-title>{{ $t(action.labelKey) }}</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>
      </template>

      <template #expanded-row="{ columns, item }">
        <tr class="storage-partitions-row" data-testid="storage-device-partitions-row">
          <td :colspan="columns.length" class="pa-3">
            <div class="storage-partitions-header">
              <v-icon icon="mdi-harddisk" size="15" />
              <span>{{ $t('node.storage.partitions.title', { count: item.partitions?.length || 0 }) }}</span>
              <span v-if="item.serial" class="text-caption text-medium-emphasis ml-2">
                SN: {{ item.serial }}
              </span>
            </div>
            <v-table v-if="item.partitions && item.partitions.length > 0" density="compact" class="mt-2">
              <thead>
                <tr>
                  <th>{{ $t('node.storage.partitions.name') }}</th>
                  <th>{{ $t('node.storage.partitions.fstype') }}</th>
                  <th>{{ $t('node.storage.columns.mountPoint') }}</th>
                  <th>{{ $t('node.storage.columns.type') }}</th>
                  <th>{{ $t('node.storage.columns.size') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="part in item.partitions" :key="`${deviceRowKey(item)}-${part.name}-${part.mount_point}`">
                  <td class="storage-mono">{{ part.name || '-' }}</td>
                  <td>{{ part.fstype || '-' }}</td>
                  <td class="storage-mono">{{ part.mount_point || '-' }}</td>
                  <td>{{ part.partition_type || '-' }}</td>
                  <td>{{ formatStorageBytes(part.size_bytes) }}</td>
                </tr>
              </tbody>
            </v-table>
            <div v-else class="text-caption text-medium-emphasis mt-2">
              {{ $t('node.storage.partitions.empty') }}
            </div>
          </td>
        </tr>
      </template>

      <template #no-data>
        <div class="storage-empty">{{ $t('node.storage.messages.empty') }}</div>
      </template>
    </v-data-table>

    <section class="storage-network-mounts mt-5" data-testid="storage-network-mounts">
      <div class="storage-section-title">
        <v-icon icon="mdi-folder-network-outline" size="17" />
        <span>{{ $t('node.storage.networkMounts.title') }}</span>
        <v-chip size="x-small" variant="tonal">{{ networkMounts.length }}</v-chip>
      </div>
      <v-table v-if="networkMounts.length > 0" density="compact" class="mt-2">
        <thead>
          <tr>
            <th>{{ $t('node.storage.networkMounts.kind') }}</th>
            <th>{{ $t('node.storage.networkMounts.source') }}</th>
            <th>{{ $t('node.storage.columns.mountPoint') }}</th>
            <th>{{ $t('node.storage.networkMounts.options') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(mount, idx) in networkMounts" :key="`${mount.source}-${mount.mount_point}-${idx}`">
            <td>
              <v-chip size="x-small" variant="tonal">{{ mount.kind || '-' }}</v-chip>
            </td>
            <td class="storage-mono">{{ mount.source || '-' }}</td>
            <td class="storage-mono">{{ mount.mount_point || '-' }}</td>
            <td class="text-caption text-medium-emphasis">{{ mount.options || '-' }}</td>
          </tr>
        </tbody>
      </v-table>
      <div v-else class="storage-empty storage-empty--compact">
        {{ $t('node.storage.networkMounts.empty') }}
      </div>
    </section>
  </div>
</template>

<style scoped>
.storage-device-cell {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.storage-partitions-row {
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.storage-partitions-header,
.storage-section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
}

.storage-mono {
  font-family: monospace;
  word-break: break-all;
}

.storage-empty {
  padding: 24px;
  text-align: center;
  color: rgb(var(--v-theme-on-surface-variant));
}

.storage-empty--compact {
  padding: 14px;
  font-size: 12px;
}
</style>
